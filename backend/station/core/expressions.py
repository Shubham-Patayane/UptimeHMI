"""Twin of frontend/packages/model/src/expressions.ts: the same grammar, messages and results, value for value.

A hand-written tokenizer and recursive-descent parser over a fixed grammar. Nothing is ever
passed to eval or exec, and identifiers only look up tag values. Numbers follow JavaScript:
every operand is a double and `+` with a string formats numbers as JavaScript's String() does.
contracts/vectors/expression-vectors.json holds the cases both implementations must agree on.
"""

import math
import re
from dataclasses import dataclass
from functools import lru_cache
from typing import Any

from station.core.wire import is_finite, type_of

MAX_NESTING = 32
type Value = float | bool | str

# JavaScript's \s, so both tokenizers skip exactly the same 25 characters.
JS_SPACE = frozenset(
    {
        "\t",  # TAB
        "\n",  # LINE FEED
        "\v",  # VERTICAL TAB
        "\f",  # FORM FEED
        "\r",  # CARRIAGE RETURN
        " ",  # SPACE
        "\u00a0",  # NO-BREAK SPACE
        "\u1680",  # OGHAM SPACE MARK
        "\u2000",  # EN QUAD
        "\u2001",  # EM QUAD
        "\u2002",  # EN SPACE
        "\u2003",  # EM SPACE
        "\u2004",  # THREE-PER-EM SPACE
        "\u2005",  # FOUR-PER-EM SPACE
        "\u2006",  # SIX-PER-EM SPACE
        "\u2007",  # FIGURE SPACE
        "\u2008",  # PUNCTUATION SPACE
        "\u2009",  # THIN SPACE
        "\u200a",  # HAIR SPACE
        "\u2028",  # LINE SEPARATOR
        "\u2029",  # PARAGRAPH SEPARATOR
        "\u202f",  # NARROW NO-BREAK SPACE
        "\u205f",  # MEDIUM MATHEMATICAL SPACE
        "\u3000",  # IDEOGRAPHIC SPACE
        "\ufeff",  # ZERO WIDTH NO-BREAK SPACE
    }
)
_NUMBER = re.compile(r"(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?", re.ASCII)
_IDENTIFIER = re.compile(r"[A-Za-z_]\w*", re.ASCII)
_REFERENCE = re.compile(r"\{([\w-]{1,48})\}", re.ASCII)
_OPERATORS = (
    "&&",
    "||",
    ">=",
    "<=",
    "==",
    "!=",
    ">",
    "<",
    "+",
    "-",
    "*",
    "/",
    "!",
    "?",
    ":",
    "(",
    ")",
)


class ExpressionError(ValueError):
    """Invalid syntax, or a value the expression cannot be evaluated against."""


@dataclass(frozen=True)
class Expression:
    root: tuple[Any, ...]
    refs: tuple[str, ...]


def _fail(message: str) -> Any:
    raise ExpressionError(message)


def _tokenize(src: str) -> list[tuple[str, Any]]:
    tokens: list[tuple[str, Any]] = []
    i = 0
    while i < len(src):
        ch = src[i]
        if ch in JS_SPACE:
            i += 1
            continue
        if number := _NUMBER.match(src, i):
            tokens.append(("num", float(number[0])))
            i = number.end()
            continue
        if identifier := _IDENTIFIER.match(src, i):
            tokens.append(("id", identifier[0]))
            i = identifier.end()
            continue
        if ch == "{":
            reference = _REFERENCE.match(src, i) or _fail("Write a tag reference as {tag-id}")
            tokens.append(("ref", reference[1]))
            i = reference.end()
            continue
        if ch in ("'", '"'):
            value = ""
            i += 1
            while i < len(src) and src[i] != ch:
                if src[i] == "\\":
                    i += 1
                if i >= len(src):
                    break
                value += src[i]
                i += 1
            if i >= len(src) or src[i] != ch:
                _fail("Unterminated string")
            i += 1
            tokens.append(("str", value))
            continue
        op = next((o for o in _OPERATORS if src.startswith(o, i)), None) or _fail(
            f"Unexpected character {ch}"
        )
        tokens.append(("op", op))
        i += len(op)
    return tokens


class _Parser:
    def __init__(self, tokens: list[tuple[str, Any]]) -> None:
        self.tokens = tokens
        self.pos = 0
        self.depth = 0
        self.refs: dict[str, None] = {}

    def peek_op(self, *ops: str) -> str | None:
        if self.pos < len(self.tokens):
            kind, value = self.tokens[self.pos]
            if kind == "op" and value in ops:
                return value
        return None

    def expect(self, op: str) -> None:
        if not self.peek_op(op):
            _fail(f"Expected {op}")
        self.pos += 1

    def nested(self, parse: Any) -> tuple[Any, ...]:
        self.depth += 1
        if self.depth > MAX_NESTING:
            _fail("Expression is nested too deeply")
        node = parse()
        self.depth -= 1
        return node

    def binary(self, parse: Any, *ops: str) -> tuple[Any, ...]:
        left = parse()
        while op := self.peek_op(*ops):
            self.pos += 1
            left = ("binary", op, left, parse())
        return left

    def primary(self) -> tuple[Any, ...]:
        if self.pos >= len(self.tokens):
            return _fail("Unexpected end of expression")
        kind, value = self.tokens[self.pos]
        self.pos += 1
        if kind in ("num", "str"):
            return ("lit", value)
        if kind == "ref":
            self.refs[value] = None
            return ("var", value)
        if kind == "id":
            if value in ("true", "false"):
                return ("lit", value == "true")
            self.refs[value] = None
            return ("var", value)
        if value == "(":
            inner = self.nested(self.ternary)
            self.expect(")")
            return inner
        return _fail(f"Unexpected {value}")

    def unary(self) -> tuple[Any, ...]:
        op = self.peek_op("!", "-")
        if not op:
            return self.primary()
        self.pos += 1
        return ("unary", op, self.nested(self.unary))

    def term(self) -> tuple[Any, ...]:
        return self.binary(self.unary, "*", "/")

    def additive(self) -> tuple[Any, ...]:
        return self.binary(self.term, "+", "-")

    def comparison(self) -> tuple[Any, ...]:
        return self.binary(self.additive, ">", ">=", "<", "<=")

    def equality(self) -> tuple[Any, ...]:
        return self.binary(self.comparison, "==", "!=")

    def logical_and(self) -> tuple[Any, ...]:
        return self.binary(self.equality, "&&")

    def logical_or(self) -> tuple[Any, ...]:
        return self.binary(self.logical_and, "||")

    def ternary(self) -> tuple[Any, ...]:
        test = self.logical_or()
        if not self.peek_op("?"):
            return test
        self.pos += 1
        yes = self.nested(self.ternary)
        self.expect(":")
        return ("cond", test, yes, self.nested(self.ternary))


@lru_cache(maxsize=1024)
def parse_expression(src: str) -> Expression:
    """Parse `src`; raises ExpressionError with a message for the engineer."""
    parser = _Parser(_tokenize(src))
    root = parser.ternary()
    if parser.pos < len(parser.tokens):
        _fail("Unexpected trailing input")
    return Expression(root, tuple(parser.refs))


def number_text(n: float) -> str:
    """JavaScript's String(number): shortest round-trip digits, exponent outside 1e-7 < |n| < 1e21."""
    if math.isnan(n):
        return "NaN"
    if math.isinf(n):
        return "Infinity" if n > 0 else "-Infinity"
    if n == 0:
        return "0"
    if n < 0:
        return "-" + number_text(-n)
    mantissa, _, exponent = repr(float(n)).partition("e")
    whole, _, fraction = mantissa.partition(".")
    digits = (whole + fraction).lstrip("0")
    point = len(whole) + int(exponent or 0) - (len(whole + fraction) - len(digits))
    digits = digits.rstrip("0")
    k = len(digits)
    if k <= point <= 21:
        return digits + "0" * (point - k)
    if 0 < point <= 21:
        return f"{digits[:point]}.{digits[point:]}"
    if -6 < point <= 0:
        return "0." + "0" * -point + digits
    e = point - 1
    sign = "+" if e >= 0 else "-"
    return f"{digits if k == 1 else digits[0] + '.' + digits[1:]}e{sign}{abs(e)}"


def _text(value: Value) -> str:
    if isinstance(value, bool):
        return "true" if value else "false"
    if isinstance(value, str):
        return value
    return number_text(value)


def _truthy(value: Value) -> bool:
    return len(value) > 0 if isinstance(value, str) else bool(value)


def _to_number(value: Value) -> float:
    return _fail("Expected a number") if isinstance(value, str) else float(value)


def _finite(n: float) -> float:
    return n if math.isfinite(n) else _fail("Non-finite result")


def _same(a: Value, b: Value) -> bool:
    return type_of(a) == type_of(b) and a == b


def _units(text: str) -> bytes:
    """UTF-16 code units, so strings order as JavaScript orders them."""
    return text.encode("utf-16-be", "surrogatepass")


def _evaluate(node: tuple[Any, ...], values: dict[str, Any]) -> Value:
    match node[0]:
        case "lit":
            return node[1]
        case "var":
            name = node[1]
            if name not in values:
                return _fail(f"Unknown tag {name}")
            value = values[name]
            if isinstance(value, bool) or is_finite(value):
                return value
            return _fail(f"No valid reading for {name}")
        case "unary":
            v = _evaluate(node[2], values)
            return (not _truthy(v)) if node[1] == "!" else _finite(-_to_number(v))
        case "cond":
            return _evaluate(node[2] if _truthy(_evaluate(node[1], values)) else node[3], values)
    op, left, right = node[1], node[2], node[3]
    if op == "&&":
        return _truthy(_evaluate(left, values)) and _truthy(_evaluate(right, values))
    if op == "||":
        return _truthy(_evaluate(left, values)) or _truthy(_evaluate(right, values))
    a, b = _evaluate(left, values), _evaluate(right, values)
    match op:
        case "==":
            return _same(a, b)
        case "!=":
            return not _same(a, b)
        case "+":
            if isinstance(a, str) or isinstance(b, str):
                return _text(a) + _text(b)
            return _finite(_to_number(a) + _to_number(b))
        case "-":
            return _finite(_to_number(a) - _to_number(b))
        case "*":
            return _finite(_to_number(a) * _to_number(b))
        case "/":
            divisor = _to_number(b)
            return _fail("Division by zero") if divisor == 0 else _finite(_to_number(a) / divisor)
    if isinstance(a, str) and isinstance(b, str):
        x: Any = _units(a)
        y: Any = _units(b)
    else:
        x, y = _to_number(a), _to_number(b)
    match op:
        case ">":
            return x > y
        case ">=":
            return x >= y
        case "<":
            return x < y
        case _:
            return x <= y


def evaluate_parsed(expression: Expression, values: dict[str, Any]) -> Value | None:
    """None for unknown tags, invalid readings, type errors or division by zero."""
    try:
        return _evaluate(expression.root, values)
    except ExpressionError, ArithmeticError, RecursionError:
        return None

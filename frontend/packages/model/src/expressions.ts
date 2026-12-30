// Safe expression evaluator for tag-driven bindings: a hand-written tokenizer and
// recursive-descent parser over a fixed grammar. No eval, no Function, no property access.
// backend/uptime_hmi/expressions.py is its twin; tests/expression-vectors.json holds the shared cases.
//
//   ternary    := logicalOr ('?' ternary ':' ternary)?
//   logicalOr  := logicalAnd ('||' logicalAnd)*
//   logicalAnd := equality ('&&' equality)*
//   equality   := comparison (('==' | '!=') comparison)*
//   comparison := additive (('>' | '>=' | '<' | '<=') additive)*
//   additive   := term (('+' | '-') term)*
//   term       := unary (('*' | '/') unary)*
//   unary      := ('!' | '-') unary | primary
//   primary    := number | string | 'true' | 'false' | identifier | '{' tag-id '}' | '(' ternary ')'
//
// `{ua_123-456}` names a tag whose ID is not a plain identifier, such as an OPC UA mapping.

export type ExpressionValue = number | boolean | string;
export type ExpressionValues = Record<string, unknown>;

type Token =
  | { type: "num"; value: number }
  | { type: "str"; value: string }
  | { type: "id"; name: string }
  | { type: "ref"; name: string }
  | { type: "op"; op: string };

type Node =
  | { type: "lit"; value: ExpressionValue }
  | { type: "var"; name: string }
  | { type: "unary"; op: string; arg: Node }
  | { type: "binary"; op: string; left: Node; right: Node }
  | { type: "cond"; test: Node; yes: Node; no: Node };

/** A parsed expression and the tag IDs it reads. */
export type Expression = { root: Node; refs: string[] };

/** Nesting of parentheses, unary operators and ternaries; deeper input is rejected, never overflows. */
export const maxNesting = 32;

class ExpressionError extends Error {}

const fail = (message: string): never => {
  throw new ExpressionError(message);
};

const operators = [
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
];

function tokenize(src: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    const num = /^(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/.exec(src.slice(i));
    if (num) {
      tokens.push({ type: "num", value: Number(num[0]) });
      i += num[0].length;
      continue;
    }
    const id = /^[A-Za-z_][\w]*/.exec(src.slice(i));
    if (id) {
      tokens.push({ type: "id", name: id[0] });
      i += id[0].length;
      continue;
    }
    if (ch === "{") {
      const ref =
        /^\{([\w-]{1,48})\}/.exec(src.slice(i)) ?? fail("Write a tag reference as {tag-id}");
      tokens.push({ type: "ref", name: ref[1] });
      i += ref[0].length;
      continue;
    }
    if (ch === '"' || ch === "'") {
      let value = "";
      i++;
      while (i < src.length && src[i] !== ch) {
        if (src[i] === "\\") i++;
        if (i >= src.length) break;
        value += src[i++];
      }
      if (src[i] !== ch) fail("Unterminated string");
      i++;
      tokens.push({ type: "str", value });
      continue;
    }
    const op = operators.find((o) => src.startsWith(o, i)) ?? fail(`Unexpected character ${ch}`);
    tokens.push({ type: "op", op });
    i += op.length;
  }
  return tokens;
}

function parse(tokens: Token[]): Expression {
  let pos = 0;
  let depth = 0;
  const refs = new Set<string>();
  const peekOp = (...ops: string[]) => {
    const t = tokens[pos];
    return t?.type === "op" && ops.includes(t.op) ? t.op : undefined;
  };
  const expect = (op: string) => {
    if (!peekOp(op)) fail(`Expected ${op}`);
    pos++;
  };
  const nested = (next: () => Node): Node => {
    if (++depth > maxNesting) fail("Expression is nested too deeply");
    const node = next();
    depth--;
    return node;
  };
  const binary =
    (next: () => Node, ...ops: string[]) =>
    (): Node => {
      let left = next();
      for (let op = peekOp(...ops); op; op = peekOp(...ops)) {
        pos++;
        left = { type: "binary", op, left, right: next() };
      }
      return left;
    };

  const primary = (): Node => {
    const t = tokens[pos++];
    if (!t) return fail("Unexpected end of expression");
    if (t.type === "num" || t.type === "str") return { type: "lit", value: t.value };
    if (t.type === "ref") {
      refs.add(t.name);
      return { type: "var", name: t.name };
    }
    if (t.type === "id") {
      if (t.name === "true" || t.name === "false") return { type: "lit", value: t.name === "true" };
      refs.add(t.name);
      return { type: "var", name: t.name };
    }
    if (t.op === "(") {
      const inner = nested(ternary);
      expect(")");
      return inner;
    }
    return fail(`Unexpected ${t.op}`);
  };
  const unary = (): Node => {
    const op = peekOp("!", "-");
    if (!op) return primary();
    pos++;
    return { type: "unary", op, arg: nested(unary) };
  };
  const term = binary(unary, "*", "/");
  const additive = binary(term, "+", "-");
  const comparison = binary(additive, ">", ">=", "<", "<=");
  const equality = binary(comparison, "==", "!=");
  const logicalAnd = binary(equality, "&&");
  const logicalOr = binary(logicalAnd, "||");
  function ternary(): Node {
    const test = logicalOr();
    if (!peekOp("?")) return test;
    pos++;
    const yes = nested(ternary);
    expect(":");
    return { type: "cond", test, yes, no: nested(ternary) };
  }

  const root = ternary();
  if (pos < tokens.length) fail("Unexpected trailing input");
  return { root, refs: [...refs] };
}

const truthy = (v: ExpressionValue) => (typeof v === "string" ? v.length > 0 : Boolean(v));

function toNumber(v: ExpressionValue): number {
  return typeof v === "string" ? fail("Expected a number") : Number(v);
}

function finite(n: number): number {
  return Number.isFinite(n) ? n : fail("Non-finite result");
}

function evaluate(node: Node, values: ExpressionValues): ExpressionValue {
  switch (node.type) {
    case "lit":
      return node.value;
    case "var": {
      if (!Object.hasOwn(values, node.name)) return fail(`Unknown tag ${node.name}`);
      const value = values[node.name];
      // An absent, faulted or non-finite reading makes the whole result unavailable.
      if (typeof value === "boolean" || (typeof value === "number" && Number.isFinite(value)))
        return value;
      return fail(`No valid reading for ${node.name}`);
    }
    case "unary": {
      const v = evaluate(node.arg, values);
      return node.op === "!" ? !truthy(v) : finite(-toNumber(v));
    }
    case "cond":
      return evaluate(truthy(evaluate(node.test, values)) ? node.yes : node.no, values);
    case "binary": {
      const { op } = node;
      if (op === "&&")
        return truthy(evaluate(node.left, values)) && truthy(evaluate(node.right, values));
      if (op === "||")
        return truthy(evaluate(node.left, values)) || truthy(evaluate(node.right, values));
      const a = evaluate(node.left, values);
      const b = evaluate(node.right, values);
      switch (op) {
        case "==":
          return a === b;
        case "!=":
          return a !== b;
        case "+":
          if (typeof a === "string" || typeof b === "string") return String(a) + String(b);
          return finite(toNumber(a) + toNumber(b));
        case "-":
          return finite(toNumber(a) - toNumber(b));
        case "*":
          return finite(toNumber(a) * toNumber(b));
        case "/": {
          const divisor = toNumber(b);
          return divisor === 0 ? fail("Division by zero") : finite(toNumber(a) / divisor);
        }
      }
      if (typeof a === "string" && typeof b === "string") {
        return op === ">" ? a > b : op === ">=" ? a >= b : op === "<" ? a < b : a <= b;
      }
      const x = toNumber(a);
      const y = toNumber(b);
      return op === ">" ? x > y : op === ">=" ? x >= y : op === "<" ? x < y : x <= y;
    }
  }
}

/** Parses `expr`; throws an Error whose message is shown to the engineer. */
export function parseExpression(expr: string): Expression {
  try {
    return parse(tokenize(expr));
  } catch (error) {
    throw new Error(error instanceof ExpressionError ? error.message : "Invalid expression");
  }
}

/** Evaluates a parsed expression; null for unknown tags, invalid readings, type errors or division by zero. */
export function evaluateParsed(expr: Expression, values: ExpressionValues): ExpressionValue | null {
  try {
    return evaluate(expr.root, values);
  } catch {
    return null;
  }
}

/** Evaluates `expr` against tag `values`; returns null for invalid syntax, unknown tags, type errors or division by zero. */
export function evaluateExpression(expr: string, values: ExpressionValues): ExpressionValue | null {
  try {
    return evaluate(parse(tokenize(expr)).root, values);
  } catch {
    return null;
  }
}

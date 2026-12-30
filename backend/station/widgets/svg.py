"""Allowlist sanitiser for SVG drawings shown inline on operator screens; mirrors shared/svg.ts step for step."""

import re

_SPACE = "[ \t\n\r\f]"
_NAME = "[^ \t\n\r\f\"'<>/=]+"
_VALUE = "(?:\"([^\"]*)\"|'([^']*)'|([^ \t\n\r\f\"'<>=`]+))"
_TAG = re.compile(
    f"<(/?)([a-zA-Z][a-zA-Z0-9:_.-]*)((?:{_SPACE}+{_NAME}(?:{_SPACE}*={_SPACE}*{_VALUE})?)*){_SPACE}*(/?)>"
)
_ATTR = re.compile(f"{_SPACE}+({_NAME})(?:{_SPACE}*={_SPACE}*{_VALUE})?")
_ATTR_NAME = re.compile(r"[a-zA-Z_:][a-zA-Z0-9_:.-]*")
_HEX_ENTITY = re.compile(r"&#x([0-9a-f]+);?", re.IGNORECASE)
_DEC_ENTITY = re.compile(r"&#([0-9]+);?")
_RASTER_DATA = re.compile(r"data:image/(png|jpe?g|gif|webp);")

_ELEMENTS = (
    "svg",
    "g",
    "defs",
    "symbol",
    "use",
    "switch",
    "path",
    "rect",
    "circle",
    "ellipse",
    "line",
    "polyline",
    "polygon",
    "text",
    "tspan",
    "textPath",
    "title",
    "desc",
    "linearGradient",
    "radialGradient",
    "stop",
    "clipPath",
    "mask",
    "pattern",
    "marker",
    "image",
    "filter",
    "feBlend",
    "feColorMatrix",
    "feComponentTransfer",
    "feComposite",
    "feDropShadow",
    "feFlood",
    "feFuncA",
    "feFuncB",
    "feFuncG",
    "feFuncR",
    "feGaussianBlur",
    "feMerge",
    "feMergeNode",
    "feMorphology",
    "feOffset",
    "feTurbulence",
    "animate",
    "animateTransform",
    "animateMotion",
    "set",
    "mpath",
)
_ALLOWED = {name.lower(): name for name in _ELEMENTS}
_DROP_WITH_CONTENT = {
    "script",
    "foreignobject",
    "iframe",
    "object",
    "embed",
    "noscript",
    "template",
    "metadata",
}

SVG_ROOT = re.compile(r"<svg[ \t\n\r\f/>]", re.IGNORECASE)
SVG_ID = re.compile(r"[A-Za-z_][A-Za-z0-9_.:-]{0,63}")


def _code_point(digits: str, base: int) -> str:
    # Long digit runs are out of range anyway, and Python refuses to parse very long ones.
    value = int(digits, base) if len(digits) <= 8 else 0x110000
    return "\ufffd" if value > 0x10FFFF else chr(value)


# Browsers decode entities in attribute values before reading a URL, so `java&#115;cript:` must count as a script URL.
def _normalized(value: str) -> str:
    value = _HEX_ENTITY.sub(lambda m: _code_point(m.group(1), 16), value)
    value = _DEC_ENTITY.sub(lambda m: _code_point(m.group(1), 10), value)
    value = re.sub("&colon;", ":", value, flags=re.IGNORECASE)
    value = re.sub("&tab;", "\t", value, flags=re.IGNORECASE)
    value = re.sub("&newline;", "\n", value, flags=re.IGNORECASE)
    return "".join(ch for ch in value if ord(ch) > 0x20).lower()


def _script_url(flat: str) -> bool:
    return "javascript:" in flat or "vbscript:" in flat


def _unsafe_value(value: str) -> bool:
    flat = _normalized(value)
    return _script_url(flat) or (flat.startswith("data:") and not _RASTER_DATA.match(flat))


def _attributes(raw: str) -> str:
    out = ""
    for match in _ATTR.finditer(raw):
        name = match.group(1)
        value = next((group for group in match.group(2, 3, 4) if group is not None), "")
        lower = name.lower()
        local = lower[lower.rfind(":") + 1 :]
        if not _ATTR_NAME.fullmatch(name) or local.startswith("on") or _unsafe_value(value):
            continue
        # An animation that targets a link could swap in a script URL after sanitising.
        if local == "attributename" and _normalized(value) in ("href", "xlink:href"):
            continue
        escaped = value.replace('"', "&quot;").replace("<", "&lt;").replace(">", "&gt;")
        out += f' {name}="{escaped}"'
    return out


# Style sheets stay inside the widget's shadow root; imports and script URLs are removed.
def _style_sheet(css: str) -> str:
    text = css.replace("<![CDATA[", "").replace("]]>", "")
    if _script_url(_normalized(text)):
        return ""
    return re.sub("@import", "", text, flags=re.IGNORECASE).replace("<", "&lt;")


def _closing(source: str, name: str, start: int) -> tuple[int, int] | None:
    match = re.compile(f"</{name}{_SPACE}*>", re.IGNORECASE).search(source, start)
    return (match.start(), match.end()) if match else None


def sanitize_svg(markup: str) -> str:
    out: list[str] = []
    at = 0
    while at < len(markup):
        lt = markup.find("<", at)
        if lt == -1:
            out.append(markup[at:])
            break
        out.append(markup[at:lt])
        if markup.startswith("<!--", lt):
            end = markup.find("-->", lt + 4)
            at = len(markup) if end == -1 else end + 3
            continue
        if markup.startswith(("<!", "<?"), lt):
            end = markup.find(">", lt + 2)
            at = len(markup) if end == -1 else end + 1
            continue
        tag = _TAG.match(markup, lt)
        if not tag:
            out.append("&lt;")
            at = lt + 1
            continue
        at = tag.end()
        slash, raw_name, raw_attrs, self_closing = (
            tag.group(1),
            tag.group(2),
            tag.group(3),
            tag.group(7),
        )
        name = raw_name.lower()
        if not slash and not self_closing and (name in _DROP_WITH_CONTENT or name == "style"):
            close = _closing(markup, name, at)
            if name == "style" and close:
                out.append(f"<style>{_style_sheet(markup[at : close[0]])}</style>")
            at = close[1] if close else len(markup)
            continue
        canonical = _ALLOWED.get(name)
        if not canonical:
            continue
        end = "/" if self_closing else ""
        out.append(f"</{canonical}>" if slash else f"<{canonical}{_attributes(raw_attrs)}{end}>")
    return "".join(out)

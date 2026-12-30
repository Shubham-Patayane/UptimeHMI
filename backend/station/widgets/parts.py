"""Parsers for diagram, pipe, image, chart, SVG, camera and plugin widgets."""

import re
from typing import Any

from station.core.tags import find_tag
from station.core.wire import InputError, has_control, is_finite, is_integer, text_length
from station.widgets.check import coordinate, exact_keys, label_text, unique_id, whole
from station.widgets.rules import accepts_tag
from station.widgets.schema import DIAGRAM_TYPES, IMAGE_FITS, LIMITS, PLUGIN_ID, SVG_PROPS
from station.widgets.svg import SVG_ID, SVG_ROOT, sanitize_svg

_PROP_KEY = re.compile(r"[A-Za-z][A-Za-z0-9_]{0,63}")
_HEX_COLOR = re.compile(r"#[0-9a-fA-F]{6}")
_IMAGE_DATA = re.compile(r"data:image/[a-zA-Z0-9.+-]+;base64,[A-Za-z0-9+/]*={0,2}")


def color(value: Any) -> bool:
    return isinstance(value, str) and (value == "" or bool(_HEX_COLOR.fullmatch(value)))


def _printable_ascii(value: str) -> bool:
    return all("!" <= character <= "~" for character in value)


def _is_image_url(url: str) -> bool:
    if not _printable_ascii(url):
        return False
    if url.startswith("https://"):
        return len(url) > 8
    if url.startswith("http://"):
        return len(url) > 7
    return url.startswith("/") and not url.startswith("//")


def diagram(
    widget: dict[str, Any], catalog: list[dict[str, Any]]
) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    items, pipes = widget["items"], widget["pipes"]
    if not isinstance(items, list) or len(items) > LIMITS["diagramItems"]:
        raise InputError(f"Use up to {LIMITS['diagramItems']} diagram items")
    if not isinstance(pipes, list) or len(pipes) > LIMITS["diagramPipes"]:
        raise InputError(f"Use up to {LIMITS['diagramPipes']} diagram pipes")
    item_ids: set[str] = set()
    parsed_items: list[dict[str, Any]] = []
    for raw in items:
        part = exact_keys(raw, ["id", "type", "tag", "x", "y"])
        tag = find_tag(part["tag"], catalog)
        if part["type"] not in DIAGRAM_TYPES or not tag or not accepts_tag(part["type"], tag):
            raise InputError("Invalid diagram item binding")
        parsed_items.append(
            {
                "id": unique_id(part["id"], item_ids),
                "type": part["type"],
                "tag": tag["id"],
                "x": coordinate(part["x"]),
                "y": coordinate(part["y"]),
            }
        )
    pipe_ids: set[str] = set()
    parsed_pipes: list[dict[str, Any]] = []
    for raw in pipes:
        part = exact_keys(raw, ["id", "from", "to", "tag"])
        tag = find_tag(part["tag"], catalog)
        ends = (part["from"], part["to"])
        known = all(
            isinstance(end, str) and any(item["id"] == end for item in parsed_items) for end in ends
        )
        if not tag or part["from"] == part["to"] or not known:
            raise InputError("Invalid diagram pipe")
        parsed_pipes.append(
            {
                "id": unique_id(part["id"], pipe_ids),
                "from": part["from"],
                "to": part["to"],
                "tag": tag["id"],
            }
        )
    return parsed_items, parsed_pipes


def pipe(widget: dict[str, Any], width: int, height: int) -> dict[str, Any]:
    points = widget["points"]
    if not isinstance(points, list) or len(points) < 2 or len(points) > LIMITS["pipePoints"]:
        raise InputError(f"Pipe needs 2–{LIMITS['pipePoints']} points")
    parsed: list[list[int]] = []
    for point in points:
        if not isinstance(point, list) or len(point) != 2:
            raise InputError("Pipe point must be [x, y]")
        parsed.append(
            [
                whole(point[0], 0, width, "Pipe points must fit inside the pipe box"),
                whole(point[1], 0, height, "Pipe points must fit inside the pipe box"),
            ]
        )
    stroke = whole(widget["stroke"], 2, 24, "Pipe width must be 2–24 pixels")
    pipe_color = widget["color"]
    if not isinstance(pipe_color, str) or (
        pipe_color != "" and not _HEX_COLOR.fullmatch(pipe_color)
    ):
        raise InputError("Pipe color must be empty or #rrggbb")
    reverse = widget["reverse"]
    if not isinstance(reverse, bool):
        raise InputError("Pipe reverse must be true or false")
    arrows = widget.get("arrows", False)
    if not isinstance(arrows, bool):
        raise InputError("Pipe arrows must be true or false")
    return {
        "points": parsed,
        "stroke": stroke,
        "color": pipe_color,
        "reverse": reverse,
        # Saved only when on, so pipes from before arrows existed stay unchanged.
        **({"arrows": True} if arrows else {}),
    }


# Uploads embed as base64 data URLs; links are absolute http(s) or same-origin paths, never protocol-relative.
def image(widget: dict[str, Any]) -> dict[str, Any]:
    src, fit = widget["src"], widget["fit"]
    message = (
        f"Image source must be empty, an image data URL up to {LIMITS['imageData']} characters "
        f"or an http(s) or / URL up to {LIMITS['imageUrl']} characters"
    )
    if not isinstance(src, str):
        raise InputError(message)
    if src != "":
        data_ok = len(src) <= LIMITS["imageData"] and bool(_IMAGE_DATA.fullmatch(src))
        url_ok = len(src) <= LIMITS["imageUrl"] and _is_image_url(src)
        if not data_ok and not url_ok:
            raise InputError(message)
    if not isinstance(fit, str) or fit not in IMAGE_FITS:
        raise InputError(f"Image fit must be {', '.join(IMAGE_FITS)}")
    return {"src": src, "fit": fit}


def columns(value: Any, catalog: list[dict[str, Any]]) -> list[str]:
    if not isinstance(value, list) or len(value) > LIMITS["tableColumns"]:
        raise InputError(
            f"Table columns must be up to {LIMITS['tableColumns']} different known tags"
        )
    seen: set[str] = set()
    for tag_id in value:
        if not isinstance(tag_id, str) or not find_tag(tag_id, catalog) or tag_id in seen:
            raise InputError(
                f"Table columns must be up to {LIMITS['tableColumns']} different known tags"
            )
        seen.add(tag_id)
    return list(value)


def bar_chart(widget: dict[str, Any], catalog: list[dict[str, Any]]) -> dict[str, Any]:
    bars, high = widget["bars"], widget["max"]
    if not isinstance(bars, list) or len(bars) > LIMITS["chartBars"]:
        raise InputError(f"Use up to {LIMITS['chartBars']} chart bars")
    parsed = []
    for raw in bars:
        bar = exact_keys(raw, ["tag", "label", "color"])
        tag = find_tag(bar["tag"], catalog) if isinstance(bar["tag"], str) else None
        if not tag or tag["type"] != "number":
            raise InputError("Each chart bar needs a known numeric tag")
        label, swatch = bar["label"], bar["color"]
        if not isinstance(label, str) or text_length(label) > LIMITS["label"] or has_control(label):
            raise InputError(
                f"Chart bar labels must be up to {LIMITS['label']} printable characters"
            )
        if not color(swatch):
            raise InputError("Chart bar colors must be empty or #rrggbb")
        parsed.append({"tag": tag["id"], "label": label.strip(), "color": swatch})
    if not is_finite(high) or high < 0:
        raise InputError("Chart maximum must be 0 (automatic) or a positive number")
    return {"bars": parsed, "max": high}


def option_list(value: Any, tag: dict[str, Any]) -> list[dict[str, Any]]:
    if not isinstance(value, list) or len(value) > LIMITS["options"]:
        raise InputError(f"Use up to {LIMITS['options']} options")
    seen: set[float] = set()
    parsed = []
    for raw in value:
        option = exact_keys(raw, ["value", "label"])
        number = option["value"]
        if not is_finite(number) or number in seen:
            raise InputError("Option values must be different finite numbers")
        if tag["type"] == "boolean" and number not in (0, 1):
            raise InputError("Options for an on/off tag use the values 0 and 1")
        seen.add(number)
        parsed.append(
            {"value": number, "label": label_text(option["label"], "Option label", LIMITS["label"])}
        )
    return parsed


def fit(value: Any, noun: str) -> str:
    if not isinstance(value, str) or value not in IMAGE_FITS:
        raise InputError(f"{noun} fit must be {', '.join(IMAGE_FITS)}")
    return value


def svg_binding(raw: Any, catalog: list[dict[str, Any]]) -> dict[str, Any]:
    binding = exact_keys(raw, ["selector", "prop", "tag", "onColor", "offColor", "min", "max"])
    selector, low, high = binding["selector"], binding["min"], binding["max"]
    if not isinstance(selector, str) or (
        selector != "" and not (selector.startswith("#") and SVG_ID.fullmatch(selector[1:]))
    ):
        raise InputError("SVG binding selector must be empty or #id")
    prop = binding["prop"]
    if not isinstance(prop, str) or prop not in SVG_PROPS:
        raise InputError(f"SVG binding property must be {', '.join(SVG_PROPS)}")
    tag = find_tag(binding["tag"], catalog) if isinstance(binding["tag"], str) else None
    if not tag:
        raise InputError("SVG binding needs a known tag")
    if not color(binding["onColor"]) or not color(binding["offColor"]):
        raise InputError("SVG binding colors must be empty or #rrggbb")
    if not is_finite(low) or not is_finite(high) or low >= high:
        raise InputError("SVG binding range needs finite numbers with min below max")
    return {
        "selector": selector,
        "prop": prop,
        "tag": tag["id"],
        "onColor": binding["onColor"],
        "offColor": binding["offColor"],
        "min": low,
        "max": high,
    }


# Markup is stored sanitised, so a saved drawing renders the same wherever it is loaded.
def svg(widget: dict[str, Any], catalog: list[dict[str, Any]]) -> dict[str, Any]:
    markup, bindings = widget["markup"], widget["bindings"]
    if not isinstance(markup, str) or text_length(markup) > LIMITS["svgMarkup"]:
        raise InputError(f"SVG markup must be text up to {LIMITS['svgMarkup']} characters")
    clean = sanitize_svg(markup).strip(" \t\n\r\f")
    if clean != "" and not SVG_ROOT.match(clean):
        raise InputError("SVG markup must start with an <svg> element")
    if not isinstance(bindings, list) or len(bindings) > LIMITS["svgBindings"]:
        raise InputError(f"Use up to {LIMITS['svgBindings']} SVG bindings")
    return {
        "markup": clean,
        "fit": fit(widget["fit"], "SVG"),
        "bindings": [svg_binding(binding, catalog) for binding in bindings],
    }


# Same addresses as image links: absolute http(s) or a same-origin path, so no script or data URL reaches the page.
def camera(widget: dict[str, Any]) -> dict[str, Any]:
    url, refresh = widget["url"], widget["refreshMs"]
    message = (
        f"Camera URL must be empty or an http(s) or / URL up to {LIMITS['imageUrl']} characters"
    )
    if not isinstance(url, str):
        raise InputError(message)
    if url != "" and (len(url) > LIMITS["imageUrl"] or not _is_image_url(url)):
        raise InputError(message)
    low, high = LIMITS["cameraRefresh"]["min"], LIMITS["cameraRefresh"]["max"]
    if not is_integer(refresh):
        raise InputError(f"Camera refresh must be 0 (live stream) or {low}–{high} ms")
    if refresh != 0 and not low <= refresh <= high:
        raise InputError(f"Camera refresh must be 0 (live stream) or {low}–{high} ms")
    return {"url": url, "fit": fit(widget["fit"], "Camera"), "refreshMs": int(refresh)}


# The plugin is a folder on the station; a layout may name one that is not installed yet, so only its shape is checked.
def custom(widget: dict[str, Any]) -> dict[str, Any]:
    plugin, props = widget["plugin"], widget["props"]
    if not isinstance(plugin, str) or (plugin != "" and not PLUGIN_ID.fullmatch(plugin)):
        raise InputError("Custom widget plugin must be empty or a lowercase folder name")
    if not isinstance(props, dict) or len(props) > LIMITS["customProps"]:
        raise InputError(
            f"Custom widget props must be an object of up to {LIMITS['customProps']} entries"
        )
    limit = LIMITS["customText"]
    for key, value in props.items():
        is_flag = isinstance(value, bool)
        is_number = is_finite(value)
        is_text = isinstance(value, str) and text_length(value) <= limit and not has_control(value)
        if (
            not isinstance(key, str)
            or not _PROP_KEY.fullmatch(key)
            or not (is_flag or is_number or is_text)
        ):
            raise InputError(
                f"Custom widget prop {key} needs a name and a number, on/off or text up to {limit} characters"
            )
    return {"plugin": plugin, "props": dict(props)}

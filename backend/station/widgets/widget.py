"""Parse one widget on a page, component or template."""

from typing import Any

from station.core.tags import find_tag
from station.core.wire import InputError, is_finite, is_integer
from station.widgets.behavior import parse_behavior
from station.widgets.binds import parse_binds
from station.widgets.cards import card_keys, card_of, parse_card_props
from station.widgets.check import exact_keys, label_text, page_target, unique_id, whole
from station.widgets.parts import (
    bar_chart,
    camera,
    columns,
    custom,
    diagram,
    image,
    option_list,
    pipe,
    svg,
)
from station.widgets.rules import (
    KINDS,
    accepts_tag,
    binding_accepts,
    button_accepts,
    is_plugin_kind,
)
from station.widgets.schema import (
    BUTTON_ACTIONS,
    CHOICE_KINDS,
    CLOCK_FORMATS,
    LIMITS,
    NAV_MODES,
    ORIENTATIONS,
    PAGE_ACTIONS,
    TREND_MINUTES,
    extra_widget_keys,
)
from station.widgets.style import style


def layer(raw: Any, catalog: list[dict[str, Any]], seen: set[str]) -> dict[str, Any]:
    item = exact_keys(raw, ["id", "name", "tag", "locked"])
    layer_id = unique_id(item["id"], seen)
    name = label_text(item["name"], "Layer name", LIMITS["name"])
    if not isinstance(item["locked"], bool):
        raise InputError("Layer lock must be true or false")
    tag = item["tag"]
    if tag != "" and not any(t["id"] == tag and t["type"] == "boolean" for t in catalog):
        raise InputError(f"Layer {name} needs an on/off tag or none")
    return {"id": layer_id, "name": name, "tag": tag, "locked": item["locked"]}


def button(
    widget: dict[str, Any], name: str, catalog: list[dict[str, Any]], base: dict[str, Any]
) -> dict[str, Any]:
    action = widget["action"]
    if not isinstance(action, str) or action not in BUTTON_ACTIONS:
        raise InputError("Button action must be momentary, toggle, write, nav, or dialog")
    target = page_target(widget["target"], "Button target must be a page id or empty")
    write_value = widget["writeValue"]
    if not is_finite(write_value):
        raise InputError("Button value must be a finite number")
    tag = find_tag(widget["tag"], catalog)
    unbound = action in PAGE_ACTIONS and widget["tag"] == ""
    if not unbound and (not tag or not button_accepts(action, tag)):
        raise InputError(f"Invalid widget binding on {name}")
    return {
        **base,
        "tag": tag["id"] if tag else "",
        "kind": "button",
        "action": action,
        "target": target,
        "writeValue": write_value,
    }


def bindings(
    value: Any, head: dict[str, Any], catalog: list[dict[str, Any]], name: str
) -> dict[str, str]:
    params = head["params"]
    if not isinstance(value, dict) or set(value) != {p["id"] for p in params}:
        raise InputError(f"Bind every parameter of {head['name']} on {name}")
    bindings: dict[str, str] = {}
    for param in params:
        tag = find_tag(value[param["id"]], catalog) if isinstance(value[param["id"]], str) else None
        if not tag or not binding_accepts(param, tag):
            raise InputError(
                f"Parameter {param['name']} of {head['name']} on {name} needs a compatible tag"
            )
        bindings[param["id"]] = tag["id"]
    return bindings


def with_extras(
    parsed: dict[str, Any], item: dict[str, Any], catalog: list[dict[str, Any]]
) -> dict[str, Any]:
    """Adds the parts any widget may have and most leave out: its bindings and its behavior."""
    extras = {}
    if "binds" in item:
        extras["binds"] = parse_binds(item["binds"], catalog, parsed["kind"])
    if "behavior" in item:
        extras["behavior"] = parse_behavior(item["behavior"], catalog, parsed)
    return {**parsed, **{key: value for key, value in extras.items() if value}}


def body(
    raw: dict[str, Any],
    surface: dict[str, Any],
    catalog: list[dict[str, Any]],
    heads: dict[str, dict[str, Any]],
) -> dict[str, Any]:
    noun = surface["noun"]
    layers = raw["layers"]
    if not isinstance(layers, list) or not layers or len(layers) > LIMITS["layers"]:
        raise InputError(f"Use 1–{LIMITS['layers']} layers per {noun}")
    layer_ids: set[str] = set()
    parsed_layers = [layer(item, catalog, layer_ids) for item in layers]
    widgets = raw["widgets"]
    if not isinstance(widgets, list) or len(widgets) > LIMITS["widgets"]:
        raise InputError(f"Use up to {LIMITS['widgets']} widgets per {noun}")
    seen: set[str] = set()
    return {
        "layers": parsed_layers,
        "widgets": [
            with_extras(widget(item, surface, layer_ids, catalog, seen, heads), item, catalog)
            for item in widgets
        ],
    }


def widget(
    item: Any,
    page: dict[str, Any],
    layer_ids: set[str],
    catalog: list[dict[str, Any]],
    seen: set[str],
    heads: dict[str, dict[str, Any]],
) -> dict[str, Any]:
    name, width, height = page["name"], page["width"], page["height"]
    kind_name = item.get("kind") if isinstance(item, dict) else None
    listed = kind_name if isinstance(kind_name, str) and kind_name in KINDS else None
    # A plugin id is accepted only when the widget also carries plugin and props.
    plugin_kind = (
        kind_name
        if isinstance(kind_name, str)
        and is_plugin_kind(kind_name)
        and (
            kind_name == "custom"
            or (isinstance(item, dict) and "plugin" in item and "props" in item)
        )
        else None
    )
    kind = listed or plugin_kind
    if not kind:
        raise InputError(f"Invalid widget binding on {name}")
    keys = ["id", "kind", "label", "tag", "layer", "x", "y", "w", "h", "style"]
    keys.extend(key for key in extra_widget_keys(kind) if key not in keys)
    keys.extend(key for key in card_keys(kind) if key not in keys)
    keys.extend(key for key in ("binds", "behavior") if key in item)
    if kind == "pipe" and "arrows" in item:
        keys.append("arrows")
    widget = exact_keys(item, keys)
    if not isinstance(widget["layer"], str) or widget["layer"] not in layer_ids:
        raise InputError(f"A widget on {name} is on an unknown layer")
    min_size, room = LIMITS["minSize"], LIMITS["outside"]
    # The designer lets widgets be parked beside the page; operators only get what is on it.
    outside = f"Widgets on {name} must stay within {room} px of the {width}×{height} screen"
    x = whole(widget["x"], -room, width + room - min_size, outside)
    y = whole(widget["y"], -room, height + room - min_size, outside)
    base = {
        "id": unique_id(widget["id"], seen),
        "label": label_text(widget["label"], f"Widget label on {name}", LIMITS["label"]),
        "layer": widget["layer"],
        "x": x,
        "y": y,
        "w": whole(widget["w"], min_size, width + room - x, outside),
        "h": whole(widget["h"], min_size, height + room - y, outside),
        "style": style(widget["style"]),
    }
    if kind == "diagram":
        if widget["tag"] != "":
            raise InputError(f"Diagram on {name} has no single tag")
        items, pipes = diagram(widget, catalog)
        return {**base, "tag": "", "kind": kind, "items": items, "pipes": pipes}
    if kind == "pipe":
        if widget["tag"] != "" and not find_tag(widget["tag"], catalog):
            raise InputError(f"Invalid widget binding on {name}")
        return {**base, "tag": widget["tag"], "kind": kind, **pipe(widget, base["w"], base["h"])}
    if kind in ("label", "rect"):
        if widget["tag"] != "":
            raise InputError(f"A {kind} widget on {name} has no tag")
        return {**base, "tag": "", "kind": kind}
    if kind == "nav":
        if widget["tag"] != "":
            raise InputError(f"A page link on {name} has no tag")
        target = page_target(widget["target"], "Page link target must be a page id or empty")
        mode = widget["mode"]
        if not isinstance(mode, str) or mode not in NAV_MODES:
            raise InputError("Page link mode must be page or dialog")
        return {**base, "tag": "", "kind": kind, "target": target, "mode": mode}
    if kind in ("embed", "separator"):
        if widget["tag"] != "":
            raise InputError(f"A {kind} widget on {name} has no tag")
        if kind == "embed":
            target = page_target(
                widget["target"], "Embedded page target must be a page id or empty"
            )
            return {**base, "tag": "", "kind": kind, "target": target}
        orientation = widget["orientation"]
        if not isinstance(orientation, str) or orientation not in ORIENTATIONS:
            raise InputError("Separator orientation must be horizontal or vertical")
        return {**base, "tag": "", "kind": kind, "orientation": orientation}
    if kind in ("image", "clock", "alarmlist", "table", "barchart"):
        if widget["tag"] != "":
            raise InputError(f"A {kind} widget on {name} has no tag")
        tagless = {**base, "tag": "", "kind": kind}
        if kind == "image":
            return {**tagless, **image(widget)}
        if kind == "table":
            return {**tagless, "columns": columns(widget["columns"], catalog)}
        if kind == "barchart":
            return {**tagless, **bar_chart(widget, catalog)}
        if kind == "alarmlist":
            limit = LIMITS["alarmRows"]
            return {
                **tagless,
                "maxRows": whole(widget["maxRows"], 1, limit, f"Alarm list rows must be 1–{limit}"),
            }
        clock_format = widget["format"]
        if not isinstance(clock_format, str) or clock_format not in CLOCK_FORMATS:
            raise InputError(f"Clock format must be {', '.join(CLOCK_FORMATS)}")
        return {**tagless, "format": clock_format}
    if kind in ("svg", "camera"):
        if widget["tag"] != "":
            raise InputError(f"A {kind} widget on {name} has no tag")
        fields = svg(widget, catalog) if kind == "svg" else camera(widget)
        return {**base, "tag": "", "kind": kind, **fields}
    if is_plugin_kind(kind):
        if widget["tag"] != "" and not find_tag(widget["tag"], catalog):
            raise InputError(f"Invalid widget binding on {name}")
        parsed = custom(widget)
        if kind != "custom" and parsed["plugin"] and parsed["plugin"] != kind:
            raise InputError(f"Plugin widget {kind} must use plugin {kind}")
        plugin = parsed["plugin"] if kind == "custom" else (parsed["plugin"] or kind)
        return {
            **base,
            "tag": widget["tag"],
            "kind": kind,
            "plugin": plugin,
            "props": parsed["props"],
        }
    if kind == "component":
        if widget["tag"] != "":
            raise InputError(f"A component widget on {name} has no tag")
        component = widget["component"]
        head = heads.get(component) if isinstance(component, str) else None
        if not head:
            raise InputError(f"A component widget on {name} needs a known component")
        return {
            **base,
            "tag": "",
            "kind": kind,
            "component": component,
            "bindings": bindings(widget["bindings"], head, catalog, name),
        }
    if kind == "button":
        return button(widget, name, catalog, base)
    if kind == "recipe":
        if widget["tag"] != "":
            raise InputError(f"A preset picker on {name} has no tag")
        if not isinstance(widget["confirm"], bool):
            raise InputError("Preset picker confirm must be true or false")
        return {**base, "tag": "", "kind": kind, "confirm": widget["confirm"]}
    packed = card_of(kind)
    if packed and packed["packed"]:
        tag = widget["tag"] if isinstance(widget["tag"], str) else ""
        if packed["bind"] == "none" and tag != "":
            raise InputError(f"A {kind} widget on {name} has no tag")
        if packed["bind"] == "optional":
            if tag != "" and not find_tag(tag, catalog):
                raise InputError(f"Invalid widget binding on {name}")
        elif packed["bind"] != "none":
            bound = find_tag(tag, catalog)
            fits = bool(bound) and (
                packed["bind"] == "any"
                or (packed["bind"] == "writable" and bound["writable"])
                or (bound["type"] == packed["bind"])
            )
            if not fits:
                raise InputError(f"Invalid widget binding on {name}")
        return {
            **base,
            "tag": tag,
            "kind": kind,
            "props": parse_card_props(widget["props"], packed),
        }
    drawn = card_of(kind)
    extras: dict[str, Any] = {}
    if (
        drawn
        and not drawn["packed"]
        and drawn["fields"]
        and kind
        not in (
            "trend",
            "button",
            "nav",
            "image",
            "clock",
            "alarmlist",
            "pipe",
            "svg",
            "camera",
            "recipe",
        )
    ):
        extras = parse_card_props(
            {field["key"]: widget[field["key"]] for field in drawn["fields"]}, drawn
        )
    if (
        drawn
        and not drawn["packed"]
        and drawn["bind"] in ("none", "optional")
        and kind not in ("pipe", "custom")
    ):
        tag = widget["tag"] if isinstance(widget["tag"], str) else ""
        if drawn["bind"] == "none" and tag != "":
            raise InputError(f"A {kind} widget on {name} has no tag")
        if tag != "":
            bound_tag = find_tag(tag, catalog)
            if not bound_tag or not accepts_tag(kind, bound_tag):
                raise InputError(f"Invalid widget binding on {name}")
        return {**base, "tag": tag, "kind": kind, **extras}
    tag = find_tag(widget["tag"], catalog)
    if not tag or not accepts_tag(kind, tag):
        raise InputError(f"Invalid widget binding on {name}")
    bound = {**base, "tag": tag["id"], "kind": kind}
    if kind in CHOICE_KINDS:
        return {**bound, "options": option_list(widget["options"], tag)}
    if kind == "stepper":
        step = widget["step"]
        if not is_finite(step) or step <= 0:
            raise InputError("Stepper step must be a positive number")
        return {**bound, "step": step}
    if kind != "trend":
        return {**bound, **extras}
    minutes = widget["minutes"]
    if not is_integer(minutes) or int(minutes) not in TREND_MINUTES:
        raise InputError(f"Trend window must be {', '.join(map(str, TREND_MINUTES))} minutes")
    return {**bound, "minutes": int(minutes)}

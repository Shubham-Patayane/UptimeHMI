"""Shared layout, tag and alarm helpers for the demo plant."""

from typing import Any

from station.widgets.screens import BASE_LAYER, DEFAULT_STYLE

ACTOR = "plant-demo"
ENDPOINTS = {
    "hot-water": "opc.tcp://127.0.0.1:4848/uptimehmi",
}
WIDTH, HEIGHT = 1280, 800
RED, AMBER, BLUE, GREEN, ORANGE, GREY = (
    "#e5534b",
    "#d29922",
    "#3d8bfd",
    "#3fb950",
    "#f0883e",
    "#6e7681",
)
# Muted hot and cold pipe tints: colour stays for state, the process lines only hint at temperature.
HOT, COLD = "#e0875a", "#6c9fd6"
# Pages lay out on a 20 px gutter between the header rule and the footer rule.
TOP, BOTTOM = 90, 720

# --- Building blocks -----------------------------------------------------------------------------


def _num(
    name: str, label: str, unit: str, low: float, high: float, writable: bool = False
) -> dict[str, Any]:
    return {
        "id": f"ua_{name}",
        "label": label,
        "type": "number",
        "unit": unit,
        "min": low,
        "max": high,
        "node": f"ns=1;s={name}",
        "writable": writable,
    }


def _bool(name: str, label: str, writable: bool = False) -> dict[str, Any]:
    return {
        "id": f"ua_{name}",
        "label": label,
        "type": "boolean",
        "unit": "",
        "min": 0,
        "max": 1,
        "node": f"ns=1;s={name}",
        "writable": writable,
    }


def _calc(
    tag_id: str, label: str, unit: str, low: float, high: float, expression: str, decimals: int
) -> dict[str, Any]:
    return {
        "id": tag_id,
        "label": label,
        "unit": unit,
        "type": "number",
        "min": low,
        "max": high,
        "expression": expression,
        "decimals": decimals,
    }


def _style(*limits: tuple[Any, ...], **changes: Any) -> dict[str, Any]:
    """`limits` are colour limits (op, value, colour[, True for blink][, "fill"]), checked top to bottom."""
    rules = [
        {
            "op": rule[0],
            "value": rule[1],
            "color": rule[2],
            **({"blink": True} if True in rule[3:] else {}),
            **({"fill": True} if "fill" in rule[3:] else {}),
        }
        for rule in limits
    ]
    return {**DEFAULT_STYLE, **changes, **({"thresholds": rules} if rules else {})}


def _w(
    kind: str,
    wid: str,
    label: str,
    tag: str,
    box: tuple[int, int, int, int],
    style: dict[str, Any] | None = None,
    **extra: Any,
) -> dict[str, Any]:
    x, y, w, h = box
    return {
        "id": wid,
        "kind": kind,
        "label": label,
        "tag": tag,
        "layer": BASE_LAYER["id"],
        "x": x,
        "y": y,
        "w": w,
        "h": h,
        "style": style or _style(),
        **extra,
    }


def _compact(
    kind: str, wid: str, label: str, tag: str, box: tuple[int, int, int, int], **style: Any
) -> dict[str, Any]:
    return _w(kind, wid, label, tag, box, _style(variant="compact", **style))


def _frame(wid: str, label: str, box: tuple[int, int, int, int]) -> dict[str, Any]:
    return _w("rect", wid, label, "", box)


def _pipe(
    wid: str,
    label: str,
    tag: str,
    box: tuple[int, int, int, int],
    points: list[list[int]],
    color: str,
    stroke: int = 8,
    arrows: bool = False,
) -> dict[str, Any]:
    extra = {"arrows": True} if arrows else {}
    return _w(
        "pipe",
        wid,
        label,
        tag,
        box,
        points=points,
        stroke=stroke,
        color=color,
        reverse=False,
        **extra,
    )


def _line(
    wid: str,
    label: str,
    tag: str,
    points: list[list[int]],
    color: str = "",
    stroke: int = 6,
    arrows: bool = False,
) -> dict[str, Any]:
    """An orthogonal pipe through absolute page `points`, in flow order; its box hugs them with room for the stroke."""
    x, y = min(p[0] for p in points) - 10, min(p[1] for p in points) - 10
    box = (x, y, max(p[0] for p in points) + 10 - x, max(p[1] for p in points) + 10 - y)
    return _pipe(
        wid, label, tag, box, [[px - x, py - y] for px, py in points], color, stroke, arrows
    )


def _cells(x: int, y: int, width: int, h: int, count: int) -> list[tuple[int, int, int, int]]:
    """`count` equal boxes across `width` with 20 px gutters."""
    w = (width - 20 * (count - 1)) // count
    return [(x + i * (w + 20), y, w, h) for i in range(count)]


def _rows(x: int, y: int, w: int, rows: list[tuple[Any, ...]]) -> list[dict[str, Any]]:
    """Compact rows 40 px high on a 50 px pitch: (kind, id, label, tag[, style changes[, widget fields]])."""
    return [
        _w(
            kind,
            wid,
            label,
            tag,
            (x, y + i * 50, w, 40),
            _style(variant="compact", **(rest[0] if rest else {})),
            **(rest[1] if len(rest) > 1 else {}),
        )
        for i, (kind, wid, label, tag, *rest) in enumerate(rows)
    ]


def _options(*pairs: tuple[float, str]) -> dict[str, Any]:
    return {"options": [{"value": value, "label": label} for value, label in pairs]}


def _preset(name: str, **values: Any) -> dict[str, Any]:
    """A preset that writes PLC tags, named here by node without the `ua_` prefix."""
    return {"name": name, "values": {f"ua_{node}": value for node, value in values.items()}}


def _trend(
    wid: str, label: str, tag: str, box: tuple[int, int, int, int], minutes: int
) -> dict[str, Any]:
    return _w("trend", wid, label, tag, box, minutes=minutes)


def _page(pid: str, name: str, widgets: list[dict[str, Any]]) -> dict[str, Any]:
    return {
        "id": pid,
        "name": name,
        "width": WIDTH,
        "height": HEIGHT,
        "scaling": "reflow",
        "useTemplate": True,
        "layers": [dict(BASE_LAYER)],
        "widgets": widgets,
    }


def _template(title: str, endpoint: str) -> dict[str, Any]:
    """Title and clock on top, the PLC endpoint at the bottom; pages use y TOP to BOTTOM.
    Page links stay with the panel's own page tabs, so the drawing does not repeat them."""
    bare = _style(hideHeader=True, fill="transparent", stroke="transparent")
    return {
        "width": WIDTH,
        "height": HEIGHT,
        "layers": [dict(BASE_LAYER)],
        "widgets": [
            _w("label", "hdr-title", title, "", (20, 10, 640, 40)),
            _w("clock", "hdr-clock", "Clock", "", (1080, 10, 180, 40), bare, format="24h"),
            _w(
                "separator",
                "hdr-rule",
                "Header rule",
                "",
                (20, 60, 1240, 20),
                orientation="horizontal",
            ),
            _w(
                "separator",
                "ftr-rule",
                "Footer rule",
                "",
                (20, 740, 1240, 20),
                orientation="horizontal",
            ),
            _w("label", "ftr-plc", f"PLC {endpoint}", "", (20, 764, 600, 26), _style(text=GREY)),
        ],
    }


def _layout(title: str, endpoint: str, pages: list[dict[str, Any]]) -> dict[str, Any]:
    return {"pages": pages, "components": [], "template": _template(title, endpoint)}


def _level(
    rule_id: str,
    label: str,
    tag: str,
    kind: str,
    threshold: float,
    hysteresis: float,
    severity: str,
    **options: Any,
) -> dict[str, Any]:
    return {
        "id": rule_id,
        "label": label,
        "tag": tag,
        "enabled": True,
        "severity": severity,
        "kind": kind,
        "threshold": threshold,
        "hysteresis": hysteresis,
        **options,
    }


def _state(rule_id: str, label: str, tag: str, severity: str, **options: Any) -> dict[str, Any]:
    return {
        "id": rule_id,
        "label": label,
        "tag": tag,
        "enabled": True,
        "severity": severity,
        "kind": "state",
        "state": True,
        **options,
    }


def _script(
    script_id: str, name: str, trigger: dict[str, Any], actions: list[dict[str, Any]]
) -> dict[str, Any]:
    # Scripts act on equipment unattended, so the demo leaves them for an admin to enable.
    return {
        "id": script_id,
        "name": name,
        "enabled": False,
        "trigger": trigger,
        "condition": "",
        "actions": actions,
    }


def _write(tag: str, expression: str) -> dict[str, Any]:
    return {"kind": "write", "tag": tag, "expression": expression}


def _log(message: str) -> dict[str, Any]:
    return {"kind": "log", "message": message}

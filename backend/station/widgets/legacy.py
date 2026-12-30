"""Upgrade pages saved before the canvas, scaling and widget style existed."""

from typing import Any

from station.core.wire import is_number
from station.widgets.cards import card_of
from station.widgets.schema import BASE_LAYER, DEFAULT_BUTTON, DEFAULT_STYLE, LIMITS, TALL_KINDS


def place_in_rows(sizes: list[tuple[int, int]], width: int) -> list[tuple[int, int]]:
    x, y, row = 20, 20, 0
    spots = []
    for w, h in sizes:
        if x > 20 and x + w > width - 20:
            x, y, row = 20, y + row + 20, 0
        spots.append((x, y))
        x += w + 20
        row = max(row, h)
    return spots


def _legacy_height(kind: Any) -> int:
    if kind == "diagram":
        return 360
    if kind == "trend":
        return 300
    return 240 if isinstance(kind, str) and kind in TALL_KINDS else 180


def _legacy_span(span: Any) -> int:
    return int(span) if is_number(span) and span in (2, 3) else 1


# Pages saved before the canvas had no size: lay their 3-column grid out on a 1280px screen.
def upgrade_page(raw: Any) -> Any:
    if not isinstance(raw, dict) or "width" in raw:
        return raw
    widgets = raw.get("widgets")
    if not isinstance(widgets, list) or not all(isinstance(w, dict) for w in widgets):
        return raw
    sizes = []
    for widget in widgets:
        span = _legacy_span(widget.get("span"))
        sizes.append((span * 400 + (span - 1) * 20, _legacy_height(widget.get("kind"))))
    spots = place_in_rows(sizes, 1280)
    bottom = max([0, *(y + size[1] for (_, y), size in zip(spots, sizes, strict=True))])
    height = min(LIMITS["screenHeight"]["max"], max(800, bottom + 20))
    return {
        **raw,
        "width": 1280,
        "height": height,
        "layers": [dict(BASE_LAYER)],
        "widgets": [
            # A full 24-widget legacy page can outgrow the tallest screen; stack the overflow at the bottom.
            {
                **{k: v for k, v in widget.items() if k != "span"},
                "layer": BASE_LAYER["id"],
                "x": x,
                "y": min(y, height - h),
                "w": w,
                "h": h,
            }
            for widget, (x, y), (w, h) in zip(widgets, spots, sizes, strict=True)
        ],
    }


def widget_defaults(widget: Any) -> Any:
    if not isinstance(widget, dict):
        return widget
    styled = widget if "style" in widget else {**widget, "style": dict(DEFAULT_STYLE)}
    if widget.get("kind") == "button":
        return {**DEFAULT_BUTTON, **styled}
    packed = card_of(widget.get("kind"))
    if packed and packed["packed"] and "props" not in styled:
        props = {}
        for field in packed["fields"]:
            fallback = field.get("fallback")
            if fallback is None:
                fallback = (
                    False if field["hold"] == "flag" else 0 if field["hold"] == "number" else ""
                )
            props[field["key"]] = fallback
        return {**styled, "props": props}
    return (
        {**styled, "mode": "page"}
        if widget.get("kind") == "nav" and "mode" not in widget
        else styled
    )


# Pages saved before scaling, widget appearance, pop-up page links, button actions and templates existed take the
# defaults. A page shows the template unless switched off, which changes nothing until a template is created.
def with_defaults(raw: Any) -> Any:
    if not isinstance(raw, dict):
        return raw
    page = {"scaling": "fit-width", "useTemplate": True, **raw}
    widgets = page.get("widgets")
    if not isinstance(widgets, list):
        return page
    return {**page, "widgets": [widget_defaults(w) for w in widgets]}

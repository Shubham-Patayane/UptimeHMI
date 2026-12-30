"""Display options, bar charts and diagrams of a widget."""

from typing import Any

import pytest

from tests.station.screen_layout import (
    DEFAULT_SIZE,
    DEFAULT_STYLE,
    LIMITS,
    STYLE_ICONS,
    STYLE_OPTION_DEFAULTS,
    WIDGET,
    parse_layout,
    with_widgets,
)

DIAGRAM = {
    "id": "plant",
    "kind": "diagram",
    "tag": "",
    "label": "Process",
    "layer": "process",
    "x": 20,
    "y": 150,
    "w": 820,
    "h": 410,
    "items": [
        {"id": "tank", "type": "tank", "tag": "level", "x": 20, "y": 30},
        {"id": "pump", "type": "pump", "tag": "pump", "x": 50, "y": 30},
    ],
    "pipes": [{"id": "feed", "from": "tank", "to": "pump", "tag": "pump"}],
}


def diagram(**changes):
    return with_widgets({**DIAGRAM, **changes})


def test_diagram_round_trips_with_per_item_and_per_pipe_tags():
    assert parse_layout(diagram()) == diagram()
    assert parse_layout(diagram(pipes=[]))["pages"][0]["widgets"][0]["pipes"] == []


@pytest.mark.parametrize(
    "changes",
    [
        {"tag": "level"},
        {"x": 2261},
        {"layer": "missing"},
        {"items": [{"id": "a", "type": "tank", "tag": "pump", "x": 1, "y": 1}], "pipes": []},
        {"items": [{"id": "a", "type": "unknown", "tag": "pump", "x": 1, "y": 1}], "pipes": []},
        {"items": [{"id": "a", "type": "tank", "tag": "level", "x": 1.5, "y": 1}], "pipes": []},
        {"items": [{"id": "a", "type": "tank", "tag": "level", "x": 101, "y": 1}], "pipes": []},
        {
            "items": [
                {"id": "a", "type": "tank", "tag": "level", "x": 1, "y": 1},
                {"id": "a", "type": "tank", "tag": "level", "x": 2, "y": 2},
            ],
            "pipes": [],
        },
        {"pipes": [{"id": "feed", "from": "tank", "to": "missing", "tag": "pump"}]},
        {"pipes": [{"id": "feed", "from": "tank", "to": "tank", "tag": "pump"}]},
        {"pipes": [{"id": "feed", "from": "tank", "to": "pump", "tag": "missing"}]},
        {
            "pipes": [
                {"id": "feed", "from": "tank", "to": "pump", "tag": "pump"},
                {"id": "feed", "from": "pump", "to": "tank", "tag": "pump"},
            ]
        },
        {
            "items": [
                {"id": f"i{n}", "type": "pump", "tag": "pump", "x": 1, "y": 1} for n in range(11)
            ],
            "pipes": [],
        },
    ],
)
def test_rejects_invalid_diagram_bindings_pipes_and_positions(changes):
    with pytest.raises(ValueError):
        parse_layout(diagram(**changes))


def test_diagram_accepts_only_known_item_types_and_bounded_pipes():
    pipes = [
        {"id": f"p{n}", "from": "tank", "to": "pump", "tag": "pump"}
        for n in range(LIMITS["diagramPipes"])
    ]
    assert parse_layout(diagram(pipes=pipes))
    with pytest.raises(ValueError, match="pipes"):
        parse_layout(
            diagram(pipes=[*pipes, {"id": "extra", "from": "tank", "to": "pump", "tag": "pump"}])
        )


def test_display_options_round_trip_when_changed_and_are_left_out_at_defaults():
    def style_of(style: dict[str, Any]) -> dict[str, Any]:
        return parse_layout(with_widgets({**WIDGET, "style": style}))["pages"][0]["widgets"][0][
            "style"
        ]

    options = {
        "font": "condensed",
        "valueSize": "xl",
        "decimals": 0,
        "showUnit": False,
        "labelPosition": "bottom",
        "align": "start",
        "sparkline": True,
        "format": "duration",
    }
    value = with_widgets({**WIDGET, "style": {**DEFAULT_STYLE, **options}})
    assert parse_layout(value) == value
    assert style_of({**DEFAULT_STYLE, **STYLE_OPTION_DEFAULTS}) == DEFAULT_STYLE
    assert style_of({**DEFAULT_STYLE, "decimals": 6}) == {**DEFAULT_STYLE, "decimals": 6}


@pytest.mark.parametrize(
    ("field", "value", "message"),
    [
        *[
            (
                "font",
                v,
                "Widget font must be theme, inter, mono, condensed, roboto, plex, grotesk, barlow, jetbrains",
            )
            for v in ("", "Inter", "serif", None, 1)
        ],
        *[
            ("format", v, "Value format must be number, duration")
            for v in ("", "Duration", "time", None, 1)
        ],
        *[
            ("valueSize", v, "Value size must be auto, sm, md, lg, xl")
            for v in ("", "xxl", "L", None, 2)
        ],
        *[
            ("decimals", v, "Decimals must be auto or 0–6")
            for v in (-1, 7, 1.5, "2", "Auto", None, True)
        ],
        *[("showUnit", v, "Show unit must be true or false") for v in ("yes", 1, None)],
        *[
            ("labelPosition", v, "Label position must be top, bottom")
            for v in ("hidden", "left", None)
        ],
        *[
            ("align", v, "Value alignment must be start, center, end")
            for v in ("left", "middle", None)
        ],
        *[("sparkline", v, "Sparkline must be true or false") for v in ("yes", 0, None)],
    ],
)
def test_display_options_reject_unknown_values(field, value, message):
    with pytest.raises(ValueError, match=f"^{message}$"):
        parse_layout(with_widgets({**WIDGET, "style": {**DEFAULT_STYLE, field: value}}))


def test_threshold_limits_that_fill_round_trip_and_are_left_out_while_off():
    def rules_of(rule: dict[str, Any]) -> list[dict[str, Any]]:
        style = {**DEFAULT_STYLE, "thresholds": [rule]}
        return parse_layout(with_widgets({**WIDGET, "style": style}))["pages"][0]["widgets"][0][
            "style"
        ]["thresholds"]

    rule = {"op": ">=", "value": 80, "color": "#e5534b"}
    assert rules_of({**rule, "fill": True}) == [{**rule, "fill": True}]
    assert rules_of({**rule, "fill": False, "blink": True}) == [{**rule, "blink": True}]
    for fill in ("yes", 1, None):
        with pytest.raises(ValueError, match=r"^Threshold fill must be true or false$"):
            rules_of({**rule, "fill": fill})


BAR_CHART = {
    "id": "chart",
    "kind": "barchart",
    "tag": "",
    "label": "Bar chart",
    "layer": "process",
    "x": 20,
    "y": 20,
    "w": 480,
    "h": 280,
    "bars": [
        {"tag": "temperature", "label": "Temperature", "color": "#e5534b"},
        {"tag": "level", "label": "", "color": ""},
    ],
    "max": 0,
}


def test_bar_charts_keep_up_to_12_numeric_bars_with_a_label_and_colour_each():
    assert DEFAULT_SIZE["barchart"] == (480, 280)
    value = with_widgets(BAR_CHART)
    assert parse_layout(value) == value
    assert (
        parse_layout(with_widgets({**BAR_CHART, "max": 250}))["pages"][0]["widgets"][0]["max"]
        == 250
    )
    trimmed = parse_layout(
        with_widgets({**BAR_CHART, "bars": [{"tag": "flow", "label": "  Flow  ", "color": ""}]})
    )
    assert trimmed["pages"][0]["widgets"][0]["bars"] == [
        {"tag": "flow", "label": "Flow", "color": ""}
    ]


BAR = {"tag": "flow", "label": "", "color": ""}


@pytest.mark.parametrize(
    ("change", "message"),
    [
        ({"bars": [BAR] * (LIMITS["chartBars"] + 1)}, r"^Use up to 12 chart bars$"),
        ({"bars": "flow"}, r"^Use up to 12 chart bars$"),
        ({"bars": [{**BAR, "tag": "missing"}]}, r"^Each chart bar needs a known numeric tag$"),
        ({"bars": [{**BAR, "tag": "pump"}]}, r"^Each chart bar needs a known numeric tag$"),
        (
            {"bars": [{**BAR, "label": "x" * (LIMITS["label"] + 1)}]},
            r"^Chart bar labels must be up to 48 printable",
        ),
        ({"bars": [{**BAR, "color": "red"}]}, r"^Chart bar colors must be empty or #rrggbb$"),
        ({"max": -1}, r"^Chart maximum must be 0 \(automatic\) or a positive number$"),
        ({"max": float("inf")}, r"^Chart maximum must be 0 \(automatic\) or a positive number$"),
        ({"max": True}, r"^Chart maximum must be 0 \(automatic\) or a positive number$"),
        ({"bars": [{**BAR, "extra": 1}]}, None),
        ({"tag": "flow"}, None),
    ],
)
def test_bar_charts_reject_bad_bars_and_scales(change, message):
    with pytest.raises(ValueError, match=message):
        parse_layout(with_widgets({**BAR_CHART, **change}))


def test_icons_rings_state_words_and_filled_buttons_round_trip_and_are_left_out_at_defaults():
    def style_of(style: dict[str, Any]) -> dict[str, Any]:
        return parse_layout(with_widgets({**WIDGET, "style": style}))["pages"][0]["widgets"][0][
            "style"
        ]

    options = {
        "icon": "droplet",
        "ring": True,
        "onText": "Ready",
        "offText": "Busy",
        "filled": True,
    }
    value = with_widgets({**WIDGET, "style": {**DEFAULT_STYLE, **options}})
    assert parse_layout(value) == value
    blank = {"icon": "", "ring": False, "onText": "", "offText": "", "filled": False}
    assert style_of({**DEFAULT_STYLE, **blank}) == DEFAULT_STYLE
    assert all(style_of({**DEFAULT_STYLE, "icon": icon})["icon"] == icon for icon in STYLE_ICONS)
    longest = "x" * LIMITS["stateText"]
    assert style_of({**DEFAULT_STYLE, "onText": longest})["onText"] == longest
    tile = with_widgets({**WIDGET, "style": {**DEFAULT_STYLE, "variant": "tile", "icon": "gauge"}})
    assert parse_layout(tile) == tile


@pytest.mark.parametrize(
    ("field", "value", "message"),
    [
        *[
            ("icon", v, "Widget icon must be empty or one of the listed icons")
            for v in ("Droplet", "heart", None, 1)
        ],
        *[("ring", v, "Full ring must be true or false") for v in ("yes", 1, None)],
        *[
            ("onText", v, "On and off text must be up to 24 printable characters")
            for v in ("x" * 25, "a\nb", None, 1)
        ],
        ("offText", False, "On and off text must be up to 24 printable characters"),
        *[("filled", v, "Filled must be true or false") for v in ("yes", 0, None)],
    ],
)
def test_new_display_options_reject_unknown_values(field, value, message):
    with pytest.raises(ValueError, match=f"^{message}$"):
        parse_layout(with_widgets({**WIDGET, "style": {**DEFAULT_STYLE, field: value}}))

"""Widget styles: their defaults, looks, value maps and expressions."""

import pytest

from tests.station.screen_layout import (
    DEFAULT_SIZE,
    DEFAULT_STYLE,
    LIMITS,
    PAGE,
    WIDGET,
    parse_layout,
    with_widgets,
)

STYLE = {
    "fill": "#102030",
    "stroke": "#AABBCC",
    "text": "",
    "radius": 0,
    "hideHeader": True,
    "valueMap": "",
    "expression": "",
    "variant": "compact",
    "size": "sm",
    "accent": "#22AA55",
    "showState": False,
}


def test_widget_style_defaults_when_omitted_and_round_trips():
    plain = {key: value for key, value in WIDGET.items() if key != "style"}
    parsed = parse_layout({"pages": [{**PAGE, "widgets": [plain]}]})["pages"][0]["widgets"][0]
    assert parsed["style"] == DEFAULT_STYLE
    assert parsed["style"] is not DEFAULT_STYLE
    for style in (STYLE, {**STYLE, "radius": 40, "hideHeader": False}):
        value = with_widgets({**WIDGET, "style": style})
        assert parse_layout(value) == value


@pytest.mark.parametrize(
    ("field", "value", "message"),
    [
        *[("fill", v, "colors") for v in ("red", "#fff", "#12345g", " #102030", None, 0)],
        ("text", "#0000001", "colors"),
        *[("radius", v, "radius") for v in (-1, 41, 2.5, "10", True, float("nan"))],
        ("hideHeader", "yes", "header"),
        ("hideHeader", 1, "header"),
    ],
)
def test_widget_style_rejects_bad_colors_radius_and_header(field, value, message):
    with pytest.raises(ValueError, match=message):
        parse_layout(with_widgets({**WIDGET, "style": {**STYLE, field: value}}))


def test_widget_style_variants_sizes_and_accents_round_trip():
    assert [DEFAULT_STYLE[k] for k in ("variant", "size", "accent", "showState")] == [
        "card",
        "md",
        "",
        True,
    ]
    assert DEFAULT_SIZE["toggle"] == (180, 30)
    for variant in ("card", "compact", "bare"):
        for size in ("sm", "md", "lg"):
            style = {
                **DEFAULT_STYLE,
                "variant": variant,
                "size": size,
                "accent": "#a1B2c3",
                "showState": False,
            }
            value = with_widgets({**WIDGET, "style": style})
            assert parse_layout(value) == value
    toggle = {
        **WIDGET,
        "kind": "toggle",
        "tag": "pump",
        "x": 20,
        "y": 20,
        "w": 160,
        "h": 30,
        "style": {**DEFAULT_STYLE, "variant": "compact"},
    }
    assert parse_layout(with_widgets(toggle)) == with_widgets(toggle)


def test_widget_styles_saved_before_variants_keep_the_card_look():
    later = ("variant", "size", "accent", "showState", "valueMap", "expression")
    legacy = {k: v for k, v in DEFAULT_STYLE.items() if k not in later}
    assert (
        parse_layout(with_widgets({**WIDGET, "style": legacy}))["pages"][0]["widgets"][0]["style"]
        == DEFAULT_STYLE
    )


@pytest.mark.parametrize(
    ("field", "value", "message"),
    [
        *[
            ("variant", v, "Widget variant must be card, compact, bare, tile, pill, status")
            for v in ("", "Card", "slim", None, 1)
        ],
        *[("size", v, "Widget size must be sm, md, lg") for v in ("", "xl", "M", None, 2)],
        *[
            ("accent", v, "Accent color must be empty or #rrggbb")
            for v in ("red", "#fff", "transparent", None, 0)
        ],
        *[("showState", v, "Show state must be true or false") for v in ("yes", 1, None)],
    ],
)
def test_widget_style_rejects_bad_variant_size_accent_and_state(field, value, message):
    with pytest.raises(ValueError, match=f"^{message}$"):
        parse_layout(with_widgets({**WIDGET, "style": {**DEFAULT_STYLE, field: value}}))


def test_widget_style_carries_an_optional_value_map():
    mapped = with_widgets({**WIDGET, "style": {**STYLE, "valueMap": "motor-state"}})
    assert parse_layout(mapped) == mapped
    legacy = {k: v for k, v in STYLE.items() if k != "valueMap"}
    assert (
        parse_layout(with_widgets({**WIDGET, "style": legacy}))["pages"][0]["widgets"][0]["style"]
        == STYLE
    )


@pytest.mark.parametrize("value_map", ["two words", "-lead", "a" * 65, None, 3])
def test_widget_value_map_must_be_an_id_or_empty(value_map):
    with pytest.raises(ValueError, match="Value map must be an id or empty"):
        parse_layout(with_widgets({**WIDGET, "style": {**STYLE, "valueMap": value_map}}))


def test_widget_style_carries_an_optional_bounded_expression():
    expressive = with_widgets(
        {**WIDGET, "style": {**STYLE, "expression": 'level > 80 ? "High" : "OK"'}}
    )
    assert parse_layout(expressive) == expressive
    longest = with_widgets({**WIDGET, "style": {**STYLE, "expression": "x" * LIMITS["expression"]}})
    assert parse_layout(longest) == longest
    legacy = {k: v for k, v in STYLE.items() if k != "expression"}
    assert (
        parse_layout(with_widgets({**WIDGET, "style": legacy}))["pages"][0]["widgets"][0]["style"]
        == STYLE
    )
    for expression in ("x" * (LIMITS["expression"] + 1), "a\nb", None, 3):
        with pytest.raises(ValueError, match="Expression"):
            parse_layout(with_widgets({**WIDGET, "style": {**STYLE, "expression": expression}}))


@pytest.mark.parametrize("style", [None, {}, {**STYLE, "shadow": True}, []])
def test_widget_style_needs_exact_fields(style):
    with pytest.raises(ValueError, match="fields"):
        parse_layout(with_widgets({**WIDGET, "style": style}))

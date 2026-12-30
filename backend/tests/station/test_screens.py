"""Layout, page, layer and screen-size rules."""

import pytest

from tests.station.screen_layout import (
    DEFAULT_LAYOUT,
    LAYER,
    LIMITS,
    PAGE,
    PUMP,
    TAGS,
    WIDGET,
    layout,
    parse_layout,
    with_layers,
    with_widgets,
)


def test_demo_screens_round_trip_as_independent_data():
    parsed = parse_layout(DEFAULT_LAYOUT)
    assert parsed == DEFAULT_LAYOUT
    assert parsed["pages"][0]["widgets"][0] is not WIDGET
    assert parsed["pages"][0]["layers"][0] is not LAYER
    assert parse_layout(with_widgets()) == with_widgets()


@pytest.mark.parametrize(
    "value",
    [
        None,
        {},
        [],
        {"pages": []},
        {"pages": [None]},
        with_widgets(widgets={}),
        {**DEFAULT_LAYOUT, "other": True},
        with_widgets(None),
        with_widgets({"id": "w"}),
        with_widgets({**WIDGET, "writable": True}),
        with_widgets({**WIDGET, "span": 1}),
        with_widgets(layers=None),
        with_widgets(layers={}),
        with_layers(None),
        with_layers({**LAYER, "extra": 1}),
        {"pages": [{key: value for key, value in PAGE.items() if key != "layers"}]},
    ],
)
def test_rejects_malformed_structures(value):
    with pytest.raises(ValueError):
        parse_layout(value)


def test_enforces_page_widget_and_layer_limits():
    widgets = [{**WIDGET, "id": f"w{i}"} for i in range(LIMITS["widgets"])]
    pages = [
        {**PAGE, "id": f"p{i}", "name": f"Page {i}", "widgets": widgets}
        for i in range(LIMITS["pages"])
    ]
    assert parse_layout({"pages": pages}) == layout(*pages)
    with pytest.raises(ValueError, match="pages"):
        parse_layout({"pages": [*pages, PAGE]})
    with pytest.raises(ValueError, match="widgets"):
        parse_layout(with_widgets(*widgets, WIDGET))
    layers = [{**LAYER, "id": f"l{i}"} for i in range(LIMITS["layers"])]
    assert parse_layout(with_layers(*layers)) == with_layers(*layers)
    for count in (0, LIMITS["layers"] + 1):
        with pytest.raises(ValueError, match="layers"):
            parse_layout(with_layers(*[{**LAYER, "id": f"l{i}"} for i in range(count)]))


def test_requires_unambiguous_names_stable_ids_and_printable_labels():
    with pytest.raises(ValueError, match="ID"):
        parse_layout({"pages": [PAGE, {**PAGE, "name": "Other"}]})
    with pytest.raises(ValueError, match="name"):
        parse_layout({"pages": [PAGE, {**PAGE, "id": "other", "name": " OVERVIEW "}]})
    with pytest.raises(ValueError, match="ID"):
        parse_layout(with_widgets(WIDGET, WIDGET))
    for widget_id in ("", "two words", "a" * 65, 12):
        with pytest.raises(ValueError, match="ID"):
            parse_layout(with_widgets({**WIDGET, "id": widget_id}))
    for label in (False, "  ", "a\nb", "x" * (LIMITS["label"] + 1)):
        with pytest.raises(ValueError, match="label"):
            parse_layout(with_widgets({**WIDGET, "label": label}))
    with pytest.raises(ValueError, match="name"):
        parse_layout({"pages": [{**PAGE, "name": "x" * (LIMITS["name"] + 1)}]})
    trimmed = parse_layout(with_widgets({**WIDGET, "label": "  Reservoir  "}))
    assert trimmed["pages"][0]["widgets"][0]["label"] == "Reservoir"


@pytest.mark.parametrize(
    ("field", "value"),
    [
        *[("x", v) for v in (-1001, 1.5, "20", None, True, float("nan"), float("inf"), 2261)],
        *[("y", v) for v in (-1001, 0.5, "20", None, False, float("inf"), 1781)],
        *[("w", v) for v in (0, 19, 20.5, "290", None, True, -290, 2261)],
        *[("h", v) for v in (0, 19, 110.5, "110", None, True, -110, 1781)],
    ],
)
def test_widgets_must_sit_on_or_beside_the_screen_on_whole_pixels(field, value):
    with pytest.raises(ValueError, match="screen"):
        parse_layout(with_widgets({**WIDGET, field: value}))


def test_widgets_may_be_parked_beside_the_screen():
    for x, y in ((-1000, -1000), (2260, 1780), (-20, 100), (1280, 100), (-10, 790)):
        parked = with_widgets({**WIDGET, "x": x, "y": y, "w": 20, "h": 20})
        assert parse_layout(parked) == parked


def test_widgets_may_reach_the_screen_edges():
    corner = {**WIDGET, "x": 1260, "y": 780, "w": 20, "h": 20}
    assert parse_layout(with_widgets(corner)) == with_widgets(corner)
    full = {**WIDGET, "x": 0, "y": 0, "w": 1280, "h": 800}
    assert parse_layout(with_widgets(full)) == with_widgets(full)
    parsed = parse_layout(with_widgets({**WIDGET, "x": 20.0}))["pages"][0]["widgets"][0]
    assert parsed["x"] == 20 and type(parsed["x"]) is int
    small = with_widgets({**WIDGET, "x": 300, "y": 220, "w": 20, "h": 20}, width=320, height=240)
    assert parse_layout(small) == small
    with pytest.raises(ValueError, match="320×240 screen"):
        parse_layout(
            with_widgets({**WIDGET, "x": 1301, "y": 0, "w": 20, "h": 20}, width=320, height=240)
        )


@pytest.mark.parametrize(
    ("field", "value"),
    [
        *[("width", v) for v in (319, 3841, 1280.5, "1280", None, True, float("inf"))],
        *[("height", v) for v in (239, 8001, 800.5, "800", None, False, float("nan"))],
    ],
)
def test_screen_size_is_bounded(field, value):
    with pytest.raises(ValueError, match=field):
        parse_layout(with_widgets(**{field: value}))


def test_screen_size_limits_are_inclusive():
    for width, height in ((320, 240), (3840, 8000)):
        value = with_widgets(width=width, height=height)
        assert parse_layout(value) == value


def test_layers_carry_an_optional_on_off_tag_and_a_lock():
    shown = with_layers({**LAYER, "tag": "pump", "locked": True}, widgets=[WIDGET])
    assert parse_layout(shown) == shown
    mapped = {**PUMP, "id": "ua_run", "node": "ns=1;s=Run"}
    value = with_layers({**LAYER, "tag": "ua_run"})
    assert parse_layout(value, [*TAGS, mapped]) == value
    for tag in ("level", "missing", None, False, 0):
        with pytest.raises(ValueError, match="tag"):
            parse_layout(with_layers({**LAYER, "tag": tag}))
    for locked in (0, 1, "false", None):
        with pytest.raises(ValueError, match="lock"):
            parse_layout(with_layers({**LAYER, "locked": locked}))
    for name in ("", "  ", "a\tb", "x" * (LIMITS["name"] + 1), 5):
        with pytest.raises(ValueError, match="name"):
            parse_layout(with_layers({**LAYER, "name": name}))
    with pytest.raises(ValueError, match="ID"):
        parse_layout(with_layers(LAYER, {**LAYER, "name": "Again"}))
    for layer_id in ("", "two words", 3):
        with pytest.raises(ValueError, match="ID"):
            parse_layout(with_layers({**LAYER, "id": layer_id}))


@pytest.mark.parametrize("layer", ["missing", "", None, 1, ["process"]])
def test_widgets_must_sit_on_a_layer_of_their_page(layer):
    with pytest.raises(ValueError, match="layer"):
        parse_layout(with_widgets({**WIDGET, "layer": layer}))

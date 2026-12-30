"""Widget kinds, the tags they accept and their default sizes."""

import pytest

from tests.station.screen_layout import (
    DEFAULT_BUTTON,
    DEFAULT_SIZE,
    KINDS,
    MAPPED,
    TAGS,
    TREND,
    WIDGET,
    parse_layout,
    with_widgets,
)
from tests.station.widget_samples import NOTE


@pytest.mark.parametrize(
    ("kind", "tag"),
    [
        ("unknown", "level"),
        ("reading", "missing"),
        ("gauge", "pump"),
        ("tank", "drain"),
        ("indicator", "speed"),
        ("toggle", "target"),
        ("setpoint", "pump"),
        ("setpoint", "level"),
    ],
)
def test_bindings_respect_kinds_types_and_write_access(kind, tag):
    with pytest.raises(ValueError, match="binding"):
        parse_layout(with_widgets({**WIDGET, "kind": kind, "tag": tag}))


SIGNAL_KINDS = (("led", "pump"), ("slider", "speed"), ("progress", "level"), ("progress", "target"))


def test_pilot_lights_sliders_and_progress_bars_round_trip():
    assert (DEFAULT_SIZE["led"], DEFAULT_SIZE["slider"], DEFAULT_SIZE["progress"]) == (
        (140, 30),
        (260, 30),
        (220, 30),
    )
    widgets = [
        {
            "id": f"w{i}",
            "kind": kind,
            "tag": tag,
            "label": "Signal",
            "layer": "process",
            "x": 20 + i * 260,
            "y": 20,
            "w": DEFAULT_SIZE[kind][0],
            "h": DEFAULT_SIZE[kind][1],
        }
        for i, (kind, tag) in enumerate(SIGNAL_KINDS)
    ]
    assert parse_layout(with_widgets(*widgets)) == with_widgets(*widgets)


@pytest.mark.parametrize(
    ("kind", "tag"),
    [
        ("led", "level"),
        ("led", ""),
        ("slider", "level"),
        ("slider", "pump"),
        ("progress", "pump"),
        ("progress", "missing"),
    ],
)
def test_signal_widgets_reject_the_wrong_tag_type(kind, tag):
    with pytest.raises(ValueError, match="binding"):
        parse_layout(with_widgets({**WIDGET, "kind": kind, "tag": tag}))


def test_slider_needs_a_writable_tag_and_signal_widgets_no_extra_fields():
    speed = next(tag for tag in TAGS if tag["id"] == "speed")
    read_only = {**speed, "id": "ua_speed", "node": "ns=1;s=Speed", "writable": False}
    slider = with_widgets({**WIDGET, "kind": "slider", "tag": "ua_speed"})
    with pytest.raises(ValueError, match="binding"):
        parse_layout(slider, [*TAGS, read_only])
    assert parse_layout(slider, [*TAGS, {**read_only, "writable": True}]) == slider
    with pytest.raises(ValueError, match="fields"):
        parse_layout(with_widgets({**WIDGET, "kind": "led", "tag": "pump", "min": 0}))


NEW_KINDS = (
    ("motor", "pump"),
    ("mixer", "speed"),
    ("compressor", "pump"),
    ("heatexchanger", "temperature"),
    ("filter", "drain"),
    ("checkvalve", "flow"),
    ("controlvalve", "speed"),
    ("sensor", "pressure"),
    ("silo", "level"),
    ("vessel", "level"),
    ("label", ""),
    ("rect", ""),
    ("button", "pump"),
    ("alarm", "drain"),
)


def test_symbol_library_and_general_widgets_round_trip():
    widgets = [
        {
            "id": f"w{i}",
            "kind": kind,
            "tag": tag,
            "label": "High level",
            "layer": "process",
            "x": 20 + (i % 5) * 250,
            "y": 20 + (i // 5) * 260,
            "w": DEFAULT_SIZE[kind][0],
            "h": DEFAULT_SIZE[kind][1],
            **(DEFAULT_BUTTON if kind == "button" else {}),
        }
        for i, (kind, tag) in enumerate(NEW_KINDS)
    ]
    assert parse_layout(with_widgets(*widgets)) == with_widgets(*widgets)


@pytest.mark.parametrize("kind", ["label", "rect"])
@pytest.mark.parametrize("tag", ["level", "missing", None, 0])
def test_tagless_label_and_frame_reject_any_tag(kind, tag):
    with pytest.raises(ValueError, match=f"{kind} widget .* has no tag"):
        parse_layout(with_widgets({**NOTE, "kind": kind, "tag": tag}))


@pytest.mark.parametrize(
    ("kind", "tag"),
    [
        ("controlvalve", "drain"),
        ("silo", "pump"),
        ("vessel", "pump"),
        ("button", "level"),
        ("alarm", "flow"),
        ("button", "missing"),
        ("motor", "missing"),
        ("sensor", ""),
    ],
)
def test_new_kinds_reject_the_wrong_tag_type(kind, tag):
    with pytest.raises(ValueError, match="binding"):
        parse_layout(with_widgets({**NOTE, "kind": kind, "tag": tag}))


def test_default_sizes_cover_every_kind():
    assert set(DEFAULT_SIZE) == set(KINDS)


def test_only_numeric_trends_accept_a_bounded_window():
    assert parse_layout(with_widgets(WIDGET)) == with_widgets(WIDGET)
    for minutes in (1, 5, 15, 60):
        value = with_widgets({**TREND, "minutes": minutes, "tag": "target"})
        assert parse_layout(value) == value
    for minutes in (0, 1.5, -1, 61, "5", float("nan"), float("inf"), None, True):
        with pytest.raises(ValueError, match="window"):
            parse_layout(with_widgets({**TREND, "minutes": minutes}))
    with pytest.raises(ValueError, match="minutes"):
        parse_layout(with_widgets({**WIDGET, "kind": "trend"}))
    with pytest.raises(ValueError, match="fields"):
        parse_layout(with_widgets({**WIDGET, "minutes": 5}))
    with pytest.raises(ValueError, match="fields"):
        parse_layout(with_widgets({**TREND, "writable": True}))
    with pytest.raises(ValueError, match="binding"):
        parse_layout(with_widgets({**TREND, "tag": "pump"}))
    value = with_widgets({**TREND, "tag": MAPPED["id"]})
    assert parse_layout(value, [*TAGS, MAPPED]) == value
    with pytest.raises(ValueError, match="binding"):
        parse_layout(value, [*TAGS, {**MAPPED, "type": "boolean"}])
    with pytest.raises(ValueError, match="binding"):
        parse_layout(value)

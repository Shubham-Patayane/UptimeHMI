"""Buttons: what they do, where they lead and what they write."""

import pytest

from tests.station.screen_layout import (
    DEFAULT_BUTTON,
    DEFAULT_SIZE,
    PUMP,
    TAGS,
    parse_layout,
    with_widgets,
)
from tests.station.widget_samples import NOTE


def test_buttons_need_a_writable_on_off_tag_and_labels_no_extra_fields():
    mapped = {**PUMP, "id": "ua_run", "node": "ns=1;s=Run", "writable": False}
    button = with_widgets({**NOTE, "kind": "button", "tag": "ua_run", **DEFAULT_BUTTON})
    with pytest.raises(ValueError, match="binding"):
        parse_layout(button, [*TAGS, mapped])
    assert parse_layout(button, [*TAGS, {**mapped, "writable": True}]) == button
    with pytest.raises(ValueError, match="fields"):
        parse_layout(with_widgets({**NOTE, "text": "extra"}))


BUTTON = {
    "id": "go",
    "kind": "button",
    "tag": "pump",
    "label": "Start",
    "layer": "process",
    "x": 20,
    "y": 20,
    "w": DEFAULT_SIZE["button"][0],
    "h": DEFAULT_SIZE["button"][1],
    **DEFAULT_BUTTON,
}


def test_buttons_saved_without_an_action_stay_momentary():
    legacy = {k: v for k, v in BUTTON.items() if k not in DEFAULT_BUTTON}
    assert parse_layout(with_widgets(legacy)) == with_widgets(BUTTON)


@pytest.mark.parametrize(
    "changes",
    [
        {"action": "toggle"},
        {"action": "write", "writeValue": 0},
        {"action": "write", "tag": "speed", "writeValue": 42.5},
        {"action": "nav", "tag": "", "target": "transfer"},
        {"action": "dialog", "tag": "", "target": ""},
        {"action": "nav", "target": "transfer"},
    ],
)
def test_button_actions_round_trip(changes):
    value = with_widgets({**BUTTON, **changes})
    assert parse_layout(value) == value


@pytest.mark.parametrize(
    ("changes", "message"),
    [
        *[
            ({"action": a}, "Button action must be momentary, toggle, write, nav, or dialog")
            for a in ("", "Toggle", "press", None, 1)
        ],
        *[
            ({"action": "nav", "target": t}, "Button target")
            for t in ("two words", "-lead", None, 3)
        ],
        *[
            ({"action": "write", "writeValue": v}, "Button value")
            for v in (float("nan"), float("inf"), "1", None, True)
        ],
        ({"action": "toggle", "tag": "speed"}, "binding"),
        ({"action": "momentary", "tag": ""}, "binding"),
        ({"action": "write", "tag": "level"}, "binding"),
        ({"action": "nav", "tag": "missing"}, "binding"),
        ({"extra": 1}, "fields"),
    ],
)
def test_button_action_target_and_value_are_validated(changes, message):
    with pytest.raises(ValueError, match=message):
        parse_layout(with_widgets({**BUTTON, **changes}))

"""Tag rules for built-in widget kinds."""

from typing import Any

from station.widgets.cards import WIDGET_CARDS, card_accepts, card_kinds, card_of
from station.widgets.schema import CHOICE_KINDS, PAGE_ACTIONS, PARAM_PREFIX, PLUGIN_ID

KINDS = card_kinds()
DEFAULT_SIZE = {card["kind"]: tuple(card["size"]) for card in WIDGET_CARDS}
TAGLESS_KINDS = tuple(card["kind"] for card in WIDGET_CARDS if card["bind"] == "none")
ANY_TAG_KINDS = tuple(card["kind"] for card in WIDGET_CARDS if card["bind"] in ("any", "optional"))


def is_plugin_kind(kind: str) -> bool:
    return kind == "custom" or (bool(PLUGIN_ID.fullmatch(kind)) and kind not in KINDS)


def accepts_tag(kind: str, tag: dict[str, Any]) -> bool:
    if is_plugin_kind(kind):
        return True
    packed = card_of(kind)
    if packed and packed["packed"]:
        return card_accepts(kind, tag)
    if kind in TAGLESS_KINDS:
        return False
    if kind in ANY_TAG_KINDS:
        return True
    if kind in CHOICE_KINDS:
        return bool(tag["writable"])
    expected = "boolean" if kind in ("indicator", "toggle", "button", "alarm", "led") else "number"
    control = kind in ("toggle", "setpoint", "button", "slider", "stepper", "textinput")
    return tag["type"] == expected and (not control or tag["writable"])


# Stands in for a parameter wherever a tag is checked, so component widgets validate like page widgets.
def param_tag(param: dict[str, Any]) -> dict[str, Any]:
    return {
        "id": PARAM_PREFIX + param["id"],
        "label": param["name"],
        "unit": "",
        "type": param["type"],
        "min": 0,
        "max": 1 if param["type"] == "boolean" else 100,
        "writable": param["writable"],
    }


def binding_accepts(param: dict[str, Any], tag: dict[str, Any]) -> bool:
    return tag["type"] == param["type"] and (not param["writable"] or bool(tag["writable"]))


# Page buttons ignore their tag; a write button may set any writable tag, numeric or on/off.
def button_accepts(action: str, tag: dict[str, Any]) -> bool:
    if action in PAGE_ACTIONS:
        return True
    return bool(tag["writable"]) if action == "write" else accepts_tag("button", tag)

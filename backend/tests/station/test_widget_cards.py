import json
from pathlib import Path

import pytest

from station.core.tags import TAGS
from station.widgets.binds import parse_binds
from station.widgets.cards import (
    PACKED_FACES,
    WIDGET_CARDS,
    card_keys,
    card_kinds,
    card_of,
    parse_card_props,
)
from station.widgets.screens import DEFAULT_LAYOUT, DEFAULT_STYLE, KINDS, accepts_tag, parse_layout

PAGE = DEFAULT_LAYOUT["pages"][0]
STYLE = dict(DEFAULT_STYLE)


def widget(kind, **fields):
    return {
        "id": fields.pop("id", kind),
        "kind": kind,
        "label": fields.pop("label", kind),
        "tag": fields.pop("tag", ""),
        "layer": "process",
        "x": 20,
        "y": 20,
        "w": 200,
        "h": 80,
        "style": STYLE,
        **fields,
    }


def test_converted_cards_keep_existing_widgets_loading():
    layout = {
        "pages": [
            {
                **PAGE,
                "widgets": [
                    widget("reading", tag="level", id="r1"),
                    widget("label", id="l1", w=200, h=40),
                    widget("indicator", tag="pump", id="i1", w=180, h=30),
                    widget(
                        "button",
                        tag="pump",
                        id="b1",
                        w=140,
                        h=30,
                        action="toggle",
                        target="",
                        writeValue=1,
                    ),
                ],
            }
        ],
        "components": [],
        "template": None,
    }
    parsed = parse_layout(layout)
    assert [item["kind"] for item in parsed["pages"][0]["widgets"]] == [
        "reading",
        "label",
        "indicator",
        "button",
    ]
    assert card_of("reading")["title"] == "Reading"
    assert card_keys("button") == ["action", "target", "writeValue"]
    packed = [card["kind"] for card in WIDGET_CARDS if card["packed"]]
    assert "badge" in packed
    for kind in packed:
        card = card_of(kind)
        assert card["packed"] is True
        assert card["face"] in PACKED_FACES
        assert card_keys(kind) == ["props"]
        props = parse_card_props({}, card)
        bind = card["bind"]
        tag = (
            ""
            if bind in ("none", "optional")
            else "pump" if bind in ("boolean", "writable", "any") else "level"
        )
        parsed = parse_layout(
            {
                "pages": [
                    {
                        **PAGE,
                        "widgets": [
                            widget(
                                kind,
                                id=kind,
                                tag=tag,
                                w=card["size"][0],
                                h=card["size"][1],
                                props=props,
                            )
                        ],
                    }
                ],
                "components": [],
                "template": None,
            }
        )
        assert parsed["pages"][0]["widgets"][0]["kind"] == kind
    assert card_kinds() == KINDS
    assert card_of("gauge")["title"] == "Gauge"
    assert card_of("tank")["title"] == "Tank"
    assert card_keys("clock") == ["format"]
    assert card_keys("nav") == ["target", "mode"]
    assert card_keys("trend") == ["minutes"]
    assert card_keys("badge") == ["props"]
    assert "badge" in KINDS


def test_card_props_come_from_the_schema():
    card = {
        "kind": "badge",
        "title": "Badge",
        "fields": ({"key": "caption", "title": "Caption", "hold": "text", "fallback": "OK"},),
    }
    assert parse_card_props({}, card) == {"caption": "OK"}


def test_packed_badge_is_accepted_by_layout_validation():
    layout = {
        "pages": [
            {
                **PAGE,
                "widgets": [
                    widget("badge", id="g1", w=160, h=48, props={"caption": "OK", "tone": "ok"}),
                ],
            }
        ],
        "components": [],
        "template": None,
    }
    parsed = parse_layout(layout)
    badge = parsed["pages"][0]["widgets"][0]
    assert badge["kind"] == "badge"
    assert badge["props"] == {"caption": "OK", "tone": "ok"}
    assert badge["tag"] == ""


def test_property_bindings_parse_and_leave_plain_widgets_alone():
    binds = parse_binds({"label": {"from": "tag", "tag": "level"}}, TAGS)
    assert binds["label"]["tag"] == "level"
    layout = {
        "pages": [
            {
                **PAGE,
                "widgets": [
                    widget(
                        "reading",
                        tag="level",
                        id="r1",
                        binds={"label": {"from": "role", "role": "operator"}},
                    )
                ],
            }
        ],
        "components": [],
        "template": None,
    }
    parsed = parse_layout(layout, TAGS)
    assert parsed["pages"][0]["widgets"][0]["binds"]["label"]["role"] == "operator"


def test_catalog_json_is_the_only_card_list():
    root = Path(__file__).parents[3]
    shared = json.loads((root / "contracts" / "widget-cards.json").read_text(encoding="utf-8"))
    assert card_kinds() == tuple(card["kind"] for card in shared)
    assert KINDS == card_kinds()
    source = (root / "backend" / "station" / "widgets" / "rules.py").read_text(encoding="utf-8")
    assert "KINDS = card_kinds()" in source
    derived = 'ANY_TAG_KINDS = tuple(card["kind"] for card in WIDGET_CARDS if card["bind"] in ("any", "optional"))'
    assert derived in source


def test_packed_and_drawn_kinds_parse_from_cards():
    assert card_of("badge")["packed"] is True
    assert card_of("sightglass")["packed"] is False
    assert "sightglass" in KINDS
    parsed = parse_layout(
        {
            "pages": [
                {
                    **PAGE,
                    "widgets": [
                        widget(
                            "badge", id="g1", w=160, h=48, props={"caption": "OK", "tone": "ok"}
                        ),
                        widget("sightglass", id="s1", tag="level", w=120, h=200),
                    ],
                }
            ],
            "components": [],
            "template": None,
        }
    )
    assert [item["kind"] for item in parsed["pages"][0]["widgets"]] == ["badge", "sightglass"]
    level = next(tag for tag in TAGS if tag["id"] == "level")
    pump = next(tag for tag in TAGS if tag["id"] == "pump")
    assert accepts_tag("sightglass", level) is True
    assert accepts_tag("sightglass", pump) is False
    assert DEFAULT_LAYOUT["pages"][0]["widgets"]
    parse_layout(DEFAULT_LAYOUT)


def test_pipe_arrows_are_saved_only_when_on():
    def parsed(**extra):
        pipe = widget(
            "pipe", points=[[10, 10], [150, 10]], stroke=6, color="", reverse=False, **extra
        )
        layout = {"pages": [{**PAGE, "widgets": [pipe]}], "components": [], "template": None}
        return parse_layout(layout)["pages"][0]["widgets"][0]

    assert parsed(arrows=True)["arrows"] is True
    assert "arrows" not in parsed(arrows=False)
    assert "arrows" not in parsed()
    with pytest.raises(ValueError, match=r"^Pipe arrows must be true or false$"):
        parsed(arrows="yes")


def test_schematic_kinds_load_with_the_tag_type_their_card_asks_for():
    level = next(tag for tag in TAGS if tag["id"] == "level")
    pump = next(tag for tag in TAGS if tag["id"] == "pump")
    assert accepts_tag("buffertank", level) and not accepts_tag("buffertank", pump)
    assert accepts_tag("inlinepump", level) and accepts_tag("inlinepump", pump)

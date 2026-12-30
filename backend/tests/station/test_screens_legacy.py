"""Pages saved by older versions, and how widgets are placed."""

import copy

import pytest

from tests.station.screen_layout import (
    BASE_LAYER,
    DEFAULT_LAYOUT,
    LIMITS,
    layout,
    parse_layout,
    place_in_rows,
    styled,
)


def test_parsed_layout_is_a_deep_copy():
    source = copy.deepcopy(DEFAULT_LAYOUT)
    parsed = parse_layout(source)
    parsed["pages"][0]["widgets"][0]["label"] = "Changed"
    parsed["pages"][0]["layers"][0]["name"] = "Changed"
    parsed["pages"][0]["widgets"][4]["items"][0]["x"] = 99
    assert source == DEFAULT_LAYOUT


def test_rows_wrap_before_the_right_margin():
    assert place_in_rows([], 1280) == []
    assert place_in_rows([(400, 180), (400, 240), (400, 100), (400, 50), (1300, 10)], 1280) == [
        (20, 20),
        (440, 20),
        (860, 20),
        (20, 280),
        (20, 350),
    ]


def test_legacy_grid_pages_upgrade_to_a_1280_canvas():
    legacy = {
        "id": "old",
        "name": "Old",
        "widgets": [
            {"id": "r", "kind": "reading", "tag": "level", "label": "Level", "span": 1},
            {"id": "g", "kind": "gauge", "tag": "flow", "label": "Flow", "span": 3},
            {"id": "t", "kind": "trend", "tag": "flow", "label": "Trend", "span": 3, "minutes": 5},
            {"id": "k", "kind": "tank", "tag": "level", "label": "Tank", "span": 2},
            {"id": "b", "kind": "bar", "tag": "level", "label": "Bar", "span": True},
        ],
    }
    parsed = parse_layout({"pages": [legacy]})
    assert parsed == layout(
        {
            "id": "old",
            "name": "Old",
            "width": 1280,
            "height": 1060,
            "scaling": "fit-width",
            "useTemplate": True,
            "layers": [BASE_LAYER],
            "widgets": [
                styled(w)
                for w in [
                    {
                        "id": "r",
                        "kind": "reading",
                        "tag": "level",
                        "label": "Level",
                        "layer": "base",
                        "x": 20,
                        "y": 20,
                        "w": 400,
                        "h": 180,
                    },
                    {
                        "id": "g",
                        "kind": "gauge",
                        "tag": "flow",
                        "label": "Flow",
                        "layer": "base",
                        "x": 20,
                        "y": 220,
                        "w": 1240,
                        "h": 240,
                    },
                    {
                        "id": "t",
                        "kind": "trend",
                        "tag": "flow",
                        "label": "Trend",
                        "layer": "base",
                        "x": 20,
                        "y": 480,
                        "w": 1240,
                        "h": 300,
                        "minutes": 5,
                    },
                    {
                        "id": "k",
                        "kind": "tank",
                        "tag": "level",
                        "label": "Tank",
                        "layer": "base",
                        "x": 20,
                        "y": 800,
                        "w": 820,
                        "h": 240,
                    },
                    {
                        "id": "b",
                        "kind": "bar",
                        "tag": "level",
                        "label": "Bar",
                        "layer": "base",
                        "x": 860,
                        "y": 800,
                        "w": 400,
                        "h": 180,
                    },
                ]
            ],
        }
    )
    assert parsed["pages"][0]["layers"][0] is not BASE_LAYER
    assert "span" in legacy["widgets"][0]
    empty = parse_layout({"pages": [{"id": "e", "name": "Empty", "widgets": []}]})
    assert empty == layout(
        {
            "id": "e",
            "name": "Empty",
            "width": 1280,
            "height": 800,
            "scaling": "fit-width",
            "useTemplate": True,
            "layers": [BASE_LAYER],
            "widgets": [],
        }
    )


def test_full_legacy_page_of_diagrams_still_fits_the_tallest_screen():
    widgets = [
        {
            "id": f"d{i}",
            "kind": "diagram",
            "tag": "",
            "label": "Plant",
            "span": 3,
            "items": [],
            "pipes": [],
        }
        for i in range(24)
    ]
    page = parse_layout({"pages": [{"id": "old", "name": "Old", "widgets": widgets}]})["pages"][0]
    assert page["height"] == LIMITS["screenHeight"]["max"]
    assert max(w["y"] + w["h"] for w in page["widgets"]) == page["height"]


def test_only_unsized_pages_with_object_widgets_are_upgraded():
    with pytest.raises(ValueError, match="fields"):
        parse_layout({"pages": [{"id": "old", "name": "Old", "widgets": [None]}]})
    with pytest.raises(ValueError, match="fields"):
        parse_layout({"pages": [{"id": "old", "name": "Old", "width": 1280, "widgets": []}]})
    with pytest.raises(ValueError, match="fields"):
        parse_layout({"pages": [{"id": "old", "name": "Old"}]})

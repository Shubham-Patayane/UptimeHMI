import json
from pathlib import Path

import pytest

from station.core.wire import InputError
from station.widgets.schema import (
    LIMITS,
    PLUGIN_ID,
    SCHEMA,
    WIDGET_KEYS,
    extra_widget_keys,
    schema_path,
)
from station.widgets.screens import DEFAULT_LAYOUT, DEFAULT_STYLE, parse_layout
from tests.station.vectors import layout_cases

ROOT = Path(__file__).resolve().parents[3]
# The front end's layoutContract test runs the same cases.
CASES = layout_cases()


def test_python_schema_loads_shared_layout_json():
    shared = json.loads((ROOT / "contracts" / "layout.json").read_text(encoding="utf-8"))
    assert schema_path().name == "layout.json"
    assert SCHEMA == shared
    assert LIMITS == shared["limits"]
    assert {kind: list(keys) for kind, keys in WIDGET_KEYS.items()} == shared["widgetKeys"]
    assert PLUGIN_ID.pattern == shared["pluginPattern"]


def test_plugin_kinds_take_plugin_keys_and_unknown_kinds_take_none():
    assert extra_widget_keys("custom") == ("plugin", "props")
    assert extra_widget_keys("tank-3d") == ("plugin", "props")
    assert extra_widget_keys("not a kind") == ()
    assert extra_widget_keys("tank") == ()


@pytest.mark.parametrize("case", CASES, ids=lambda case: case["why"])
def test_layouts_match_the_browser(case):
    if "output" in case:
        assert parse_layout(case["input"]) == case["output"]
    else:
        with pytest.raises(InputError) as caught:
            parse_layout(case["input"])
        assert str(caught.value) == case["error"]


def test_layout_parser_still_rejects_a_bad_page_size_and_an_unknown_kind():
    page = DEFAULT_LAYOUT["pages"][0]
    with pytest.raises(InputError):
        parse_layout({**DEFAULT_LAYOUT, "pages": [{**page, "width": 10}]})
    with pytest.raises(InputError):
        parse_layout(
            {
                "pages": [
                    {
                        **page,
                        "widgets": [
                            {
                                "id": "bad",
                                "kind": "not-a-kind",
                                "label": "X",
                                "tag": "",
                                "layer": page["layers"][0]["id"],
                                "x": 20,
                                "y": 20,
                                "w": 80,
                                "h": 40,
                                "style": dict(DEFAULT_STYLE),
                            }
                        ],
                    }
                ],
                "components": [],
                "template": None,
            }
        )

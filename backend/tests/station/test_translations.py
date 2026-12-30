import copy
import json
from pathlib import Path

import pytest

from station.core.translations import SCREEN_LANGUAGES, TRANSLATION_LIMITS, parse_translations
from station.core.wire import InputError
from station.widgets.screens import DEFAULT_LAYOUT, parse_layout

# tests/translations.test.ts reads the same file.
VECTORS = json.loads(
    (Path(__file__).parents[3] / "contracts" / "vectors" / "translation-vectors.json").read_text(
        "utf-8"
    )
)
FRENCH = {
    "languages": ["fr"],
    "texts": {"Overview": {"fr": "Vue d’ensemble"}, "Tank level": {"fr": "Niveau"}},
}


def test_languages_match_the_frontend_list():
    assert SCREEN_LANGUAGES == ("en", "fr")


@pytest.mark.parametrize("case", VECTORS["valid"])
def test_valid_vectors(case):
    assert parse_translations(case["input"]) == case["output"]


@pytest.mark.parametrize("case", VECTORS["invalid"])
def test_invalid_vectors(case):
    with pytest.raises(InputError) as caught:
        parse_translations(case["input"])
    assert str(caught.value) == case["error"]


def test_limits():
    texts = {f"t{i}": {"fr": "x"} for i in range(TRANSLATION_LIMITS["entries"] + 1)}
    with pytest.raises(InputError, match="Use up to 2000 translated texts"):
        parse_translations({"languages": ["fr"], "texts": texts})
    with pytest.raises(InputError, match="up to 500"):
        parse_translations({"languages": ["fr"], "texts": {"Pump": {"fr": "x" * 501}}})
    assert parse_translations({"languages": ["fr"], "texts": {"p" * 500: {"fr": "x" * 500}}})


def test_layouts_without_translations_parse_unchanged_and_round_trip_with_them():
    plain = parse_layout(copy.deepcopy(DEFAULT_LAYOUT))
    assert "translations" not in plain
    layout = parse_layout({**copy.deepcopy(DEFAULT_LAYOUT), "translations": FRENCH})
    assert layout["translations"] == FRENCH
    assert parse_layout(json.loads(json.dumps(layout))) == layout
    assert "translations" not in parse_layout(
        {**copy.deepcopy(DEFAULT_LAYOUT), "translations": {"languages": [], "texts": {}}}
    )
    with pytest.raises(InputError, match="distinct codes"):
        parse_layout(
            {**copy.deepcopy(DEFAULT_LAYOUT), "translations": {"languages": ["jp"], "texts": {}}}
        )

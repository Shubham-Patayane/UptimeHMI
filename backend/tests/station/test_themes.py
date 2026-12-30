"""App themes saved with a project."""

import pytest

from station.core.project import DEMO_PROJECT, parse_project
from station.core.themes import parse_themes
from station.core.wire import InputError
from tests.station.vectors import theme_cases

VECTORS = theme_cases()


@pytest.mark.parametrize("case", VECTORS, ids=lambda case: case["why"])
def test_vectors_match_the_browser(case):
    if case["ok"]:
        assert parse_themes(case["themes"]) == case["themes"]
    else:
        with pytest.raises(InputError):
            parse_themes(case["themes"])


def test_a_project_keeps_its_themes_and_one_without_them_stays_unchanged():
    themes = next(case["themes"] for case in VECTORS if case["why"] == "one theme")
    assert "themes" not in parse_project(DEMO_PROJECT)
    assert "themes" not in parse_project({**DEMO_PROJECT, "themes": []})
    saved = parse_project({**DEMO_PROJECT, "themes": themes})
    assert saved["themes"] == themes
    assert parse_project(saved) == saved

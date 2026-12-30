"""The project's fonts, theme and page scaling."""

import pytest

from tests.station.screen_layout import (
    DEFAULT_THEME,
    PAGE,
    PROJECT_FONTS,
    parse_layout,
)


def test_pages_default_to_fit_width_and_accept_only_known_scaling():
    unscaled = {key: value for key, value in PAGE.items() if key != "scaling"}
    assert parse_layout({"pages": [unscaled]})["pages"][0]["scaling"] == "fit-width"
    for scaling in ("fit-width", "fit", "fixed"):
        assert (
            parse_layout({"pages": [{**PAGE, "scaling": scaling}]})["pages"][0]["scaling"]
            == scaling
        )
    for scaling in ("", "fill", "FIT", None, 1, ["fit"]):
        with pytest.raises(ValueError, match="scaling"):
            parse_layout({"pages": [{**PAGE, "scaling": scaling}]})


def test_layouts_carry_a_project_font_left_out_while_it_is_inter():
    plain = {"pages": [PAGE], "components": [], "template": None}
    assert parse_layout(plain) == plain
    assert parse_layout({**plain, "font": "inter"}) == plain
    for font in PROJECT_FONTS[1:]:
        assert parse_layout({**plain, "font": font}) == {**plain, "font": font}
    for font in ("", "Inter", "serif", None, 1):
        with pytest.raises(
            ValueError,
            match=r"^Project font must be inter, system, mono, condensed, roboto, plex, "
            r"grotesk, barlow, jetbrains$",
        ):
            parse_layout({**plain, "font": font})


def test_layouts_carry_a_number_font_left_out_while_it_follows_the_project_font():
    plain = {"pages": [PAGE], "components": [], "template": None}
    assert parse_layout({**plain, "valueFont": "theme"}) == plain
    for font in PROJECT_FONTS:
        value = {**plain, "font": "barlow", "valueFont": font}
        assert parse_layout(value) == value
    for font in ("", "Theme", "serif", None, 1):
        with pytest.raises(ValueError, match=r"^Number font must be theme, inter, system, mono, "):
            parse_layout({**plain, "valueFont": font})


WARM = {
    "accent": "#b0602e",
    "background": "#f3ede4",
    "surface": "#fffaf3",
    "text": "#2e2016",
    "radius": 14,
}


def test_layouts_carry_a_project_theme_left_out_while_it_is_the_default():
    plain = {"pages": [PAGE], "components": [], "template": None}
    assert parse_layout(plain) == plain
    assert parse_layout({**plain, "theme": DEFAULT_THEME}) == plain
    for theme in (WARM, {**DEFAULT_THEME, "accent": "#b0602e"}, {**DEFAULT_THEME, "radius": 0}):
        assert parse_layout({**plain, "theme": theme}) == {**plain, "theme": theme}
    assert parse_layout({**plain, "font": "mono", "theme": WARM}) == {
        **plain,
        "font": "mono",
        "theme": WARM,
    }


@pytest.mark.parametrize(
    ("theme", "message"),
    [
        ({**DEFAULT_THEME, "accent": "red"}, "^Theme colors must be empty or #rrggbb$"),
        ({**DEFAULT_THEME, "surface": "#fff"}, "^Theme colors must be empty or #rrggbb$"),
        ({**DEFAULT_THEME, "text": None}, "^Theme colors must be empty or #rrggbb$"),
        ({**DEFAULT_THEME, "radius": 41}, "^Theme corner radius must be 0–40 pixels$"),
        ({**DEFAULT_THEME, "radius": 2.5}, "^Theme corner radius must be 0–40 pixels$"),
        ({**DEFAULT_THEME, "radius": True}, "^Theme corner radius must be 0–40 pixels$"),
        ({"accent": ""}, "fields"),
        ({**DEFAULT_THEME, "shadow": True}, "fields"),
        (None, "fields"),
    ],
)
def test_project_theme_rejects_bad_colors_radius_and_fields(theme, message):
    with pytest.raises(ValueError, match=message):
        parse_layout({"pages": [PAGE], "components": [], "template": None, "theme": theme})

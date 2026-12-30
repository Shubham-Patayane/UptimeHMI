"""Page links, embedded pages and separators."""

import pytest

from tests.station.screen_layout import (
    DEFAULT_SIZE,
    LIMITS,
    WIDGET,
    parse_layout,
    with_widgets,
)

LINK = {
    "id": "to-transfer",
    "kind": "nav",
    "tag": "",
    "label": "Go to page",
    "layer": "process",
    "x": 20,
    "y": 20,
    "w": DEFAULT_SIZE["nav"][0],
    "h": DEFAULT_SIZE["nav"][1],
    "target": "transfer",
    "mode": "page",
}


def test_page_links_round_trip_with_or_without_a_target():
    assert LIMITS["pages"] == 32
    assert parse_layout(with_widgets(LINK)) == with_widgets(LINK)
    assert parse_layout(with_widgets({**LINK, "target": ""})) == with_widgets(
        {**LINK, "target": ""}
    )


@pytest.mark.parametrize("target", ["two words", "-lead", "a" * 65, None, 3])
def test_page_link_target_must_be_a_page_id_or_empty(target):
    with pytest.raises(ValueError, match="Page link target must be a page id or empty"):
        parse_layout(with_widgets({**LINK, "target": target}))


@pytest.mark.parametrize("tag", ["pump", "missing", None])
def test_page_link_rejects_any_tag(tag):
    with pytest.raises(ValueError, match=r"page link .* has no tag"):
        parse_layout(with_widgets({**LINK, "tag": tag}))


def test_page_link_needs_its_target_field():
    with pytest.raises(ValueError, match="fields"):
        parse_layout(with_widgets({k: v for k, v in LINK.items() if k != "target"}))


def test_page_link_opens_as_a_page_or_a_dialog_and_defaults_to_page():
    dialog = with_widgets({**LINK, "mode": "dialog"})
    assert parse_layout(dialog) == dialog
    legacy = {k: v for k, v in LINK.items() if k != "mode"}
    assert parse_layout(with_widgets(legacy)) == with_widgets(LINK)


@pytest.mark.parametrize("mode", ["", "Dialog", "popup", None, 1])
def test_page_link_mode_is_bounded(mode):
    with pytest.raises(ValueError, match="Page link mode must be page or dialog"):
        parse_layout(with_widgets({**LINK, "mode": mode}))


EMBED = {
    "id": "inset",
    "kind": "embed",
    "tag": "",
    "label": "Embedded page",
    "layer": "process",
    "x": 20,
    "y": 20,
    "w": DEFAULT_SIZE["embed"][0],
    "h": DEFAULT_SIZE["embed"][1],
    "target": "transfer",
}


SEPARATOR = {
    "id": "rule",
    "kind": "separator",
    "tag": "",
    "label": "Separator",
    "layer": "process",
    "x": 20,
    "y": 320,
    "w": DEFAULT_SIZE["separator"][0],
    "h": DEFAULT_SIZE["separator"][1],
    "orientation": "horizontal",
}


def test_embedded_pages_and_separators_round_trip_without_a_tag():
    assert (DEFAULT_SIZE["embed"], DEFAULT_SIZE["separator"]) == ((420, 280), (240, 20))
    for widget in (
        EMBED,
        {**EMBED, "target": ""},
        SEPARATOR,
        {**SEPARATOR, "orientation": "vertical"},
    ):
        assert parse_layout(with_widgets(widget)) == with_widgets(widget)


@pytest.mark.parametrize("target", ["two words", "-lead", None, 3])
def test_embedded_page_target_must_be_a_page_id_or_empty(target):
    with pytest.raises(ValueError, match="Embedded page target must be a page id or empty"):
        parse_layout(with_widgets({**EMBED, "target": target}))


@pytest.mark.parametrize("orientation", ["", "Horizontal", "diagonal", None])
def test_separator_orientation_is_bounded(orientation):
    with pytest.raises(ValueError, match="Separator orientation"):
        parse_layout(with_widgets({**SEPARATOR, "orientation": orientation}))


@pytest.mark.parametrize("widget", [EMBED, SEPARATOR], ids=lambda w: w["kind"])
def test_embed_and_separator_reject_tags_and_extra_fields(widget):
    for tag in ("level", "pump", None):
        with pytest.raises(ValueError, match=f"{widget['kind']} widget .* has no tag"):
            parse_layout(with_widgets({**widget, "tag": tag}))
    with pytest.raises(ValueError, match="fields"):
        parse_layout(with_widgets({**widget, "extra": 1}))
    first_extra = next(k for k in widget if k not in WIDGET)
    with pytest.raises(ValueError, match="fields"):
        parse_layout(with_widgets({k: v for k, v in widget.items() if k != first_extra}))

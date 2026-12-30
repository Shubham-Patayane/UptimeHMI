"""Images, clocks, alarm lists and tables."""

import pytest

from tests.station.screen_layout import (
    DEFAULT_SIZE,
    LIMITS,
    MAPPED,
    TAGS,
    WIDGET,
    parse_layout,
    with_widgets,
)


def extra(kind, x, y=20, **fields):
    return {
        "id": kind,
        "kind": kind,
        "tag": "",
        "label": kind,
        "layer": "process",
        "x": x,
        "y": y,
        "w": DEFAULT_SIZE[kind][0],
        "h": DEFAULT_SIZE[kind][1],
        **fields,
    }


IMAGE = extra("image", 20, src="", fit="contain")


CLOCK = extra("clock", 440, format="24h")


ALARMS = extra("alarmlist", 640, maxRows=8)


TABLE = extra("table", 20, 300, columns=[])


EXTRA_WIDGETS = (IMAGE, CLOCK, ALARMS, TABLE)


def test_image_clock_alarm_list_and_table_round_trip_without_a_tag():
    assert parse_layout(with_widgets(*EXTRA_WIDGETS)) == with_widgets(*EXTRA_WIDGETS)
    assert [DEFAULT_SIZE[k] for k in ("image", "clock", "alarmlist", "table")] == [
        (400, 260),
        (180, 64),
        (380, 200),
        (420, 220),
    ]


@pytest.mark.parametrize("widget", EXTRA_WIDGETS, ids=lambda w: w["kind"])
@pytest.mark.parametrize("tag", ["level", "pump", "missing", None])
def test_extra_widgets_reject_any_tag(widget, tag):
    with pytest.raises(ValueError, match=f"{widget['kind']} widget .* has no tag"):
        parse_layout(with_widgets({**widget, "tag": tag}))


@pytest.mark.parametrize("widget", EXTRA_WIDGETS, ids=lambda w: w["kind"])
def test_extra_widgets_need_exact_fields(widget):
    with pytest.raises(ValueError, match="fields"):
        parse_layout(with_widgets({**widget, "extra": 1}))
    first_extra = next(k for k in widget if k not in WIDGET)
    with pytest.raises(ValueError, match="fields"):
        parse_layout(with_widgets({k: v for k, v in widget.items() if k != first_extra}))


@pytest.mark.parametrize(
    "src",
    [
        "",
        "data:image/png;base64,iVBORw0KGgo=",
        "https://plant.example/p&id.png?v=2",
        "http://10.0.0.5/a.svg",
        "/static/plant.webp",
        "/",
        "data:image/svg+xml;base64," + "A" * (LIMITS["imageData"] - 26),
        "https://x/" + "a" * (LIMITS["imageUrl"] - 10),
    ],
)
@pytest.mark.parametrize("fit", ["contain", "cover", "fill"])
def test_image_accepts_data_urls_links_and_fits(src, fit):
    value = with_widgets({**IMAGE, "src": src, "fit": fit})
    assert parse_layout(value) == value


@pytest.mark.parametrize(
    "src",
    [
        "javascript:alert(1)",
        "data:text/html;base64,PHA+",
        "data:image/png,raw",
        "//evil.example/a.png",
        "https://",
        "https://a b",
        "ftp://x/a.png",
        "plant.png",
        " /a.png",
        "/a.png\n",
        None,
        3,
        "data:image/png;base64," + "A" * (LIMITS["imageData"] - 21),
        "https://x/" + "a" * (LIMITS["imageUrl"] - 9),
    ],
)
def test_image_rejects_unsafe_or_oversized_sources(src):
    with pytest.raises(ValueError, match="Image source"):
        parse_layout(with_widgets({**IMAGE, "src": src}))


@pytest.mark.parametrize("fit", ["", "stretch", "Contain", None])
def test_image_fit_is_bounded(fit):
    with pytest.raises(ValueError, match="Image fit"):
        parse_layout(with_widgets({**IMAGE, "fit": fit}))


def test_clock_formats_and_alarm_rows_are_bounded():
    for clock_format in ("12h", "datetime"):
        value = with_widgets({**CLOCK, "format": clock_format})
        assert parse_layout(value) == value
    for clock_format in ("24H", "iso", "", None):
        with pytest.raises(ValueError, match="Clock format"):
            parse_layout(with_widgets({**CLOCK, "format": clock_format}))
    for rows in (1, LIMITS["alarmRows"], 8.0):
        parsed = parse_layout(with_widgets({**ALARMS, "maxRows": rows}))["pages"][0]["widgets"][0]
        assert parsed["maxRows"] == rows and type(parsed["maxRows"]) is int
    for rows in (0, 51, 2.5, "8", True, float("nan"), None):
        with pytest.raises(ValueError, match="Alarm list rows"):
            parse_layout(with_widgets({**ALARMS, "maxRows": rows}))


def test_table_columns_are_unique_known_tags_up_to_the_limit():
    columns = [tag["id"] for tag in TAGS]
    assert parse_layout(with_widgets({**TABLE, "columns": columns})) == with_widgets(
        {**TABLE, "columns": columns}
    )
    mapped = with_widgets({**TABLE, "columns": ["ua_flow"]})
    assert parse_layout(mapped, [*TAGS, MAPPED]) == mapped
    wide = [{**TAGS[0], "id": f"t{i}"} for i in range(LIMITS["tableColumns"] + 1)]
    full = with_widgets({**TABLE, "columns": [t["id"] for t in wide[1:]]})
    assert parse_layout(full, wide) == full
    for bad in (
        ["missing"],
        ["level", "level"],
        [1],
        "level",
        None,
        [t["id"] for t in wide],
        [["level"]],
    ):
        with pytest.raises(ValueError, match="Table columns"):
            parse_layout(with_widgets({**TABLE, "columns": bad}), [*wide, *TAGS])

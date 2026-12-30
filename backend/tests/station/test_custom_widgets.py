"""Drawings, radial menus, cameras and custom widgets in a layout."""

import copy
import json

import pytest

from station.core.wire import InputError
from station.runtime.app import create_station_app
from station.widgets.screens import DEFAULT_LAYOUT, DEFAULT_STYLE, LIMITS, parse_layout
from station.widgets.svg import sanitize_svg
from tests.station.conftest import serve

PAGE = DEFAULT_LAYOUT["pages"][0]


BOX = {"layer": "process", "x": 20, "y": 20, "w": 320, "h": 240, "style": dict(DEFAULT_STYLE)}


DRAWING = '<svg viewBox="0 0 10 10"><rect id="lamp" width="10" height="10"/></svg>'


BINDING = {
    "selector": "#lamp",
    "prop": "fill",
    "tag": "pump",
    "onColor": "#00ff00",
    "offColor": "#000000",
    "min": 0,
    "max": 1,
}


SVG = {
    **BOX,
    "id": "svg1",
    "kind": "svg",
    "label": "Drawing",
    "tag": "",
    "markup": DRAWING,
    "fit": "contain",
    "bindings": [BINDING],
}


RADIAL = {**BOX, "id": "rad1", "kind": "radial", "label": "Flow", "tag": "flow"}


CAMERA = {
    **BOX,
    "id": "cam1",
    "kind": "camera",
    "label": "Camera",
    "tag": "",
    "url": "http://10.0.0.9/mjpeg",
    "fit": "cover",
    "refreshMs": 0,
}


CUSTOM = {
    **BOX,
    "id": "cus1",
    "kind": "custom",
    "label": "Plugin",
    "tag": "level",
    "plugin": "tank-3d",
    "props": {"color": "#fff", "rings": 3, "glow": True},
}


# The same hostile sample and expected output are asserted in tests/customWidgets.test.ts.
HOSTILE = (
    '<?xml version="1.0"?><!-- note --><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10" '
    'onload="alert(1)"><script>alert(2)</script><foreignObject><div>x</div></foreignObject>'
    '<a href="javascript:alert(3)"><rect id="r1" width="5" height="5" fill="red" onclick=\'x()\'/></a>'
    '<image href="java&#115;cript:alert(4)"/><image href="data:image/png;base64,AAAA"/><use href="data:text/html,hi"/>'
    '<circle id=c1 r=2 style="fill:url(javascript:alert(5))"/><set attributeName="href" to="#a"/>'
    '<style>@import url(x.css); .a{fill:red}</style><LINEARGRADIENT id="g"/><text id="t">1 < 2</text>'
    "<img src=x onerror=alert(7)></svg>"
)


CLEANED = (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect id="r1" width="5" height="5" fill="red"/>'
    '<image/><image href="data:image/png;base64,AAAA"/><use/><circle id="c1" r="2"/><set to="#a"/>'
    '<style> url(x.css); .a{fill:red}</style><linearGradient id="g"/><text id="t">1 &lt; 2</text></svg>'
)


def layout(*widgets):
    return {"pages": [{**PAGE, "widgets": list(widgets)}], "components": [], "template": None}


def parsed(widget):
    return parse_layout(layout(widget))["pages"][0]["widgets"][0]


def test_sanitiser_matches_the_typescript_output_and_is_stable():
    assert sanitize_svg(HOSTILE) == CLEANED
    assert sanitize_svg(CLEANED) == CLEANED
    assert (
        sanitize_svg('<svg><a xlink:href=" JaVa\tScRiPt&colon;x()">t</a></svg>') == "<svg>t</svg>"
    )
    assert (
        sanitize_svg("<svg><img/src=x/onerror=alert(1)></svg>")
        == "<svg>&lt;img/src=x/onerror=alert(1)></svg>"
    )
    assert sanitize_svg("<svg><script>never closed") == "<svg>"
    huge = f'<svg><rect fill="&#{"9" * 5000};"/></svg>'
    assert sanitize_svg(huge) == huge


def test_new_kinds_round_trip_and_old_layouts_parse_unchanged():
    assert parse_layout(DEFAULT_LAYOUT) == DEFAULT_LAYOUT
    sdk = {**CUSTOM, "id": "cus3", "kind": "tank-3d", "plugin": "tank-3d"}
    for widget in (
        SVG,
        RADIAL,
        CAMERA,
        CUSTOM,
        sdk,
        {**CUSTOM, "id": "cus2", "tag": "", "plugin": "", "props": {}},
    ):
        assert parsed(widget) == widget
    assert parsed({**SVG, "markup": ""}) == {**SVG, "markup": ""}
    assert parsed({**CAMERA, "url": "/cams/1.jpg", "refreshMs": 1000})["refreshMs"] == 1000


def test_svg_markup_is_stored_sanitised():
    assert parsed({**SVG, "markup": f"\n {HOSTILE} \n"})["markup"] == CLEANED


@pytest.mark.parametrize(
    "widget",
    [
        {**SVG, "tag": "pump"},
        {**SVG, "markup": "x" * (LIMITS["svgMarkup"] + 1)},
        {**SVG, "markup": "<div>no</div>"},
        {**SVG, "markup": 42},
        {**SVG, "fit": "stretch"},
        {**SVG, "bindings": [BINDING] * (LIMITS["svgBindings"] + 1)},
        *(
            {**SVG, "bindings": [{**BINDING, **bad}]}
            for bad in (
                {"selector": "lamp"},
                {"selector": "#1x"},
                {"selector": "#a b"},
                {"prop": "href"},
                {"tag": "missing"},
                {"onColor": "red"},
                {"offColor": "#fff"},
                {"min": 5, "max": 5},
                {"max": float("nan")},
                {"min": "0"},
                {"min": True},
                {"extra": 1},
            )
        ),
        {**RADIAL, "tag": "pump"},
        {**RADIAL, "tag": ""},
        *(
            {**CAMERA, "url": url}
            for url in (
                "javascript:alert(1)",
                "data:image/png;base64,AAAA",
                "//evil.example/cam",
                "ftp://cam/x",
                "http://cam/a b",
                "http://cam/" + "x" * LIMITS["imageUrl"],
            )
        ),
        *({**CAMERA, "refreshMs": ms} for ms in (-1, 100, 249, 60_001, 1.5, "0", True)),
        {**CAMERA, "tag": "flow"},
        {**CAMERA, "fit": ""},
        *(
            {**CUSTOM, "plugin": plugin}
            for plugin in ("../x", "Tank", "a/b", ".hidden", "-x", "x" * 65)
        ),
        {**CUSTOM, "tag": "missing"},
        {**CUSTOM, "props": []},
        {**CUSTOM, "props": {"1x": 1}},
        {**CUSTOM, "props": {"__proto__x": 1}},
        {**CUSTOM, "props": {"a": None}},
        {**CUSTOM, "props": {"a": {"b": 1}}},
        {**CUSTOM, "props": {"a": float("nan")}},
        {**CUSTOM, "props": {"a": "line\nbreak"}},
        {**CUSTOM, "props": {"a": "x" * (LIMITS["customText"] + 1)}},
        {**CUSTOM, "props": {f"p{i}": i for i in range(LIMITS["customProps"] + 1)}},
        {k: v for k, v in CUSTOM.items() if k != "plugin"},
    ],
)
def test_new_kinds_reject_what_the_typescript_schema_rejects(widget):
    with pytest.raises(InputError):
        parse_layout(layout(widget))


def test_station_save_accepts_a_legal_svg_whose_json_exceeds_128kb():
    markup = '<svg viewBox="0 0 10 10"><text>' + ("A" * 150_000) + "</text></svg>"
    widget = {**SVG, "markup": markup, "bindings": []}
    with serve(create_station_app(":memory:")) as host:
        station = host.app.state.runtime.station
        project = copy.deepcopy(station.project)
        page = project["layout"]["pages"][0]
        page["widgets"] = [*page["widgets"], widget]
        body = {"kind": "save", "revision": station.config["revision"], "project": project}
        assert len(json.dumps(body)) > 128 * 1024
        saved = host.post("/api/command", body)
        assert saved.status_code == 200
        stored = station.project["layout"]["pages"][0]["widgets"][-1]
        assert (
            stored["kind"] == "svg"
            and stored["markup"].startswith("<svg")
            and "A" * 100 in stored["markup"]
        )

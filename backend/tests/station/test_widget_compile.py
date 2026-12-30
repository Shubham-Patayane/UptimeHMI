"""Widgets written in TypeScript are compiled when they are installed."""

import json

import pytest

from station.core.wire import InputError
from station.runtime.app import create_station_app
from station.widgets.custom import install_plugin, list_plugins, plugin_script
from station.widgets.frame import FRAME_CSP
from tests.station.conftest import serve
from tests.station.custom_setup import FILL_METER, write_plugin


def test_typescript_widget_compiles_on_install_and_keeps_javascript_widgets(tmp_path):
    listing = install_plugin(
        tmp_path,
        {
            "files": {
                "manifest.json": json.dumps({**FILL_METER, "id": "ts-meter", "entry": "widget.ts"}),
                "widget.ts": (
                    "const root = document.getElementById('root')\n"
                    "uptime_hmi.onUpdate(state => { root!.textContent = state.label })\n"
                ),
            }
        },
    )
    assert listing["entry"] == "widget.ts"
    compiled = plugin_script(tmp_path, "ts-meter")
    assert "uptime_hmi.onUpdate" in compiled
    assert "root!" not in compiled
    js = install_plugin(
        tmp_path,
        {"files": {"manifest.json": json.dumps(FILL_METER), "widget.js": "window.meter = true"}},
    )
    assert js["id"] == "fill-meter"
    assert plugin_script(tmp_path, "fill-meter") == "window.meter = true"


def test_typescript_compile_errors_are_rejected(tmp_path):
    with pytest.raises(InputError, match="Could not compile"):
        install_plugin(
            tmp_path,
            {
                "files": {
                    "manifest.json": json.dumps(
                        {**FILL_METER, "id": "bad-ts", "entry": "widget.ts"}
                    ),
                    "widget.ts": "const n: number = 'nope'\n",
                }
            },
        )
    with serve(create_station_app(":memory:", widgets=tmp_path)) as host:
        bad = host.post(
            "/api/custom-widgets",
            {
                "files": {
                    "manifest.json": json.dumps(
                        {**FILL_METER, "id": "bad-ts", "entry": "widget.ts"}
                    ),
                    "widget.ts": "const n: number = 'nope'\n",
                }
            },
        )
        assert bad.status_code == 400
        assert "Could not compile" in bad.text


def test_tsx_widget_compiles_and_the_frame_gets_javascript(tmp_path):
    listing = install_plugin(
        tmp_path,
        {
            "files": {
                "manifest.json": json.dumps(
                    {**FILL_METER, "id": "tsx-meter", "entry": "widget.tsx"}
                ),
                "widget.tsx": "const view = <div className='meter'>{uptime_hmi.state?.label ?? ''}</div>\n"
                "document.getElementById('root')!.append(view)\n",
            }
        },
    )
    assert listing["entry"] == "widget.tsx"
    compiled = plugin_script(tmp_path, "tsx-meter")
    assert "uptime_hmi.h" in compiled
    assert "<div" not in compiled
    with serve(create_station_app(":memory:", widgets=tmp_path)) as host:
        script = host.get("/api/custom-widgets/tsx-meter/widget.js")
        assert script.status_code == 200
        assert script.headers["content-type"].startswith("text/javascript")
        assert "uptime_hmi.h" in script.text
        assert "widget.tsx" not in script.text
        frame = host.get("/api/custom-widgets/tsx-meter/frame")
        assert frame.status_code == 200
        assert frame.headers["content-security-policy"] == FRAME_CSP
        assert "uptime_hmi.h" in frame.text
        assert "<div className" not in frame.text


def test_copied_typescript_widget_with_a_compile_error_stays_listed(tmp_path):
    write_plugin(
        tmp_path,
        "bad-ts",
        {**FILL_METER, "id": "bad-ts", "entry": "widget.ts"},
        script="const n: number = 'nope'\n",
        entry="widget.ts",
    )
    assert [item["id"] for item in list_plugins(tmp_path)] == ["bad-ts"]
    with pytest.raises(InputError, match="Could not compile"):
        plugin_script(tmp_path, "bad-ts")
    with serve(create_station_app(":memory:", widgets=tmp_path)) as host:
        listed = host.get("/api/custom-widgets")
        assert listed.status_code == 200
        assert [item["id"] for item in listed.json()] == ["bad-ts"]
        script = host.get("/api/custom-widgets/bad-ts/widget.js")
        assert script.status_code == 400
        assert "Could not compile" in script.text

"""Custom widget folders: finding, serving and installing them."""

import json

import pytest

from station.core.wire import InputError
from station.runtime.app import create_station_app
from station.widgets.custom import install_plugin, list_plugins, plugin_script
from station.widgets.frame import FRAME_CSP
from station.widgets.manifest import parse_manifest
from tests.station.conftest import serve
from tests.station.custom_setup import FILL_METER, write_plugin


def test_listing_keeps_valid_plugins_and_skips_broken_ones(tmp_path):
    write_plugin(tmp_path, "gauge-3d")
    write_plugin(tmp_path, "wrong-id", {"id": "other", "title": "X"})
    write_plugin(tmp_path, "escape", {"id": "escape", "title": "X", "entry": "../secret.js"})
    write_plugin(
        tmp_path,
        "bad-prop",
        {"id": "bad-prop", "title": "X", "props": [{"key": "a", "type": "number", "default": "3"}]},
    )
    (tmp_path / "Upper").mkdir()
    (tmp_path / "notes.txt").write_text("x", encoding="utf-8")
    (tmp_path / "broken").mkdir()
    (tmp_path / "broken" / "manifest.json").write_text("{not json", encoding="utf-8")
    assert list_plugins(tmp_path) == [
        {
            "id": "gauge-3d",
            "title": "Gauge-3D",
            "description": "Demo",
            "entry": "widget.js",
            "defaultSize": [300, 200],
            "size": [300, 200],
            "bind": "optional",
            "props": [{"key": "rings", "label": "Rings", "type": "number", "default": 3}],
            "fields": [{"key": "rings", "title": "Rings", "hold": "number", "fallback": 3}],
            "sdk": False,
        }
    ]
    assert list_plugins(tmp_path / "missing") == []
    assert parse_manifest({"id": "a", "title": "A"}, "a")["defaultSize"] == [320, 220]
    assert parse_manifest({"id": "a", "title": "A", "tags": ["level", "ua_tank", "level"]}, "a")[
        "tags"
    ] == [
        "level",
        "ua_tank",
    ]
    with pytest.raises(InputError, match="tag IDs"):
        parse_manifest({"id": "a", "title": "A", "tags": ["bad id"]}, "a")


@pytest.mark.parametrize(
    "plugin_id",
    [
        "..",
        "../gauge-3d",
        "gauge-3d/../gauge-3d",
        "Gauge-3d",
        "",
        "a" * 65,
        "missing",
    ],
)
def test_scripts_resolve_only_inside_known_plugin_folders(tmp_path, plugin_id):
    write_plugin(tmp_path / "widgets", "gauge-3d")
    (tmp_path / "secret.js").write_text("secret", encoding="utf-8")
    assert plugin_script(tmp_path / "widgets", "gauge-3d") == "window.loaded = true"
    with pytest.raises(LookupError):
        plugin_script(tmp_path / "widgets", plugin_id)


def test_station_lists_serves_and_frames_plugins(tmp_path):
    write_plugin(tmp_path, "gauge-3d", script="document.body.dataset.x = '</script><!--'")
    with serve(create_station_app(":memory:", widgets=tmp_path)) as host:
        listing = host.get("/api/custom-widgets")
        assert listing.status_code == 200
        assert [p["id"] for p in listing.json()] == ["gauge-3d"]
        assert listing.json()[0]["fields"][0]["key"] == "rings"

        script = host.get("/api/custom-widgets/gauge-3d/widget.js")
        assert script.status_code == 200
        assert script.headers["content-type"].startswith("text/javascript")
        assert script.text == "document.body.dataset.x = '</script><!--'"

        frame = host.get("/api/custom-widgets/gauge-3d/frame")
        assert frame.status_code == 200
        assert frame.headers["content-type"].startswith("text/html")
        assert frame.headers["content-security-policy"] == FRAME_CSP
        assert FRAME_CSP.startswith("sandbox allow-scripts;")
        assert "<\\/script><\\!--" in frame.text
        assert frame.text.count("</script>") == 2
        assert "frame-ancestors 'none'" in host.get("/").headers["content-security-policy"]

        for path in (
            "/api/custom-widgets/..%2F..%2Fsecret/widget.js",
            "/api/custom-widgets/../widget.js",
            "/api/custom-widgets/GAUGE-3D/widget.js",
            "/api/custom-widgets/nope/frame",
            "/api/custom-widgets/%2e%2e/widget.js",
        ):
            assert host.get(path).status_code == 404, path


def test_sdk_widget_installs_and_appears_in_the_palette_list(tmp_path):
    listing = install_plugin(
        tmp_path,
        {"files": {"manifest.json": json.dumps(FILL_METER), "widget.js": "window.meter = true"}},
    )
    assert listing["id"] == "fill-meter"
    assert listing["fields"][0]["bindable"] is True
    assert listing["sdk"] is True
    assert [item["id"] for item in list_plugins(tmp_path)] == ["fill-meter"]
    with serve(create_station_app(":memory:", widgets=tmp_path)) as host:
        listed = host.get("/api/custom-widgets")
        assert listed.status_code == 200
        assert [item["id"] for item in listed.json()] == ["fill-meter"]
        installed = host.post(
            "/api/custom-widgets",
            {
                "files": {
                    "manifest.json": json.dumps({**FILL_METER, "id": "fill-meter"}),
                    "widget.js": "window.ok = 1",
                }
            },
        )
        assert installed.status_code == 200
        assert installed.json()["title"] == "Fill meter"


def test_sdk_upload_rejects_a_bad_manifest_and_path_traversal(tmp_path):
    with pytest.raises(InputError, match="Manifest"):
        install_plugin(tmp_path, {"files": {"manifest.json": "{", "widget.js": "x"}})
    with pytest.raises(InputError, match="plain names"):
        install_plugin(
            tmp_path,
            {"files": {"manifest.json": json.dumps(FILL_METER), "../widget.js": "x"}},
        )
    with pytest.raises(InputError, match="unique key"):
        parse_manifest(
            {
                **FILL_METER,
                "fields": [{"key": "1bad", "title": "X", "hold": "text", "fallback": ""}],
            },
            "fill-meter",
        )
    huge = "x" * (512 * 1024 + 1)
    with pytest.raises(InputError, match="512"):
        install_plugin(
            tmp_path, {"files": {"manifest.json": json.dumps(FILL_METER), "widget.js": huge}}
        )
    with serve(create_station_app(":memory:", widgets=tmp_path)) as host:
        bad = host.post(
            "/api/custom-widgets",
            {"files": {"manifest.json": json.dumps({"id": "Bad", "title": "X"}), "widget.js": "x"}},
        )
        assert bad.status_code == 400
        escape = host.post(
            "/api/custom-widgets",
            {"files": {"manifest.json": json.dumps(FILL_METER), "..\\widget.js": "x"}},
        )
        assert escape.status_code == 400


def test_plugin_id_cannot_match_a_built_in_kind(tmp_path):
    with pytest.raises(InputError, match="built-in kind"):
        parse_manifest({"id": "gauge", "title": "Gauge"}, "gauge")

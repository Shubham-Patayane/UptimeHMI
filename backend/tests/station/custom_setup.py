"""Widgets and plugin folders for the custom widget tests."""

import json


def write_plugin(root, plugin_id, manifest=None, script="window.loaded = true", entry="widget.js"):
    folder = root / plugin_id
    folder.mkdir(parents=True)
    body = {
        "id": plugin_id,
        "title": plugin_id.title(),
        "description": "Demo",
        "entry": entry,
        "defaultSize": [300, 200],
        "props": [{"key": "rings", "label": "Rings", "type": "number", "default": 3}],
    }
    (folder / "manifest.json").write_text(
        json.dumps(manifest if manifest is not None else body), encoding="utf-8"
    )
    (folder / entry).write_text(script, encoding="utf-8")
    return folder


FILL_METER = {
    "id": "fill-meter",
    "title": "Fill meter",
    "description": "Shows a tank fill as a labelled bar",
    "size": [220, 88],
    "bind": "number",
    "entry": "widget.js",
    "fields": [
        {
            "key": "caption",
            "title": "Caption",
            "hold": "text",
            "fallback": "Fill",
            "bindable": True,
        },
        {
            "key": "tone",
            "title": "Tone",
            "hold": "choice",
            "fallback": "ok",
            "choices": ["ok", "warn", "alarm"],
        },
    ],
    "tags": ["level"],
}

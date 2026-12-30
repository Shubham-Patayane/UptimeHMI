"""UptimeHMI widget SDK: folders under `<project root>/widgets/<id>/` holding a manifest.json and one script.

Plugins run in a sandboxed frame with an opaque origin. They see live values through postMessage and can only ask
the panel to write a tag; the panel sends that write through the normal command path, with its checks and audit.
A project author installs a folder; the station lists each valid widget on its own in the palette.
"""

import logging
import re
import shutil
from pathlib import Path
from typing import Any

from station.core import wire
from station.widgets.cards import card_kinds
from station.widgets.compile import COMPILED, compile_widget, needs_compile, write_compiled
from station.widgets.manifest import parse_manifest
from station.widgets.screens import PLUGIN_ID

log = logging.getLogger("uptime_hmi")

MANIFEST_BYTES = 64 * 1024
SCRIPT_BYTES = 512 * 1024
_FILE_NAME = re.compile(r"[A-Za-z0-9_-][A-Za-z0-9_.-]{0,63}")
INSTALL_LIMIT = MANIFEST_BYTES + SCRIPT_BYTES + 8 * 1024


def _inside(root: Path, path: Path) -> Path | None:
    """`path` resolved, when it is a regular file that stays inside `root` after following links."""
    try:
        resolved = path.resolve(strict=True)
        return (
            resolved
            if resolved.is_relative_to(root.resolve(strict=True)) and resolved.is_file()
            else None
        )
    except OSError:
        return None


def _manifest(root: Path, plugin_id: str) -> dict[str, Any]:
    file = _inside(root, root / plugin_id / "manifest.json")
    if file is None or file.stat().st_size > MANIFEST_BYTES:
        raise LookupError(plugin_id)
    return parse_manifest(wire.loads(file.read_text(encoding="utf-8")), plugin_id)


def list_plugins(root: Path) -> list[dict[str, Any]]:
    """Every usable plugin under `root`, sorted by id. Broken folders are logged and left out."""
    if not root.is_dir():
        return []
    plugins = []
    for folder in sorted(root.iterdir()):
        if not folder.is_dir() or not PLUGIN_ID.fullmatch(folder.name):
            continue
        try:
            listing = _manifest(root, folder.name)
        except (LookupError, ValueError, OSError, wire.InputError) as error:
            log.warning("Skipping custom widget %s: %s", folder.name, error)
            continue
        try:
            plugin_script(root, folder.name)
        except LookupError as error:
            log.warning("Skipping custom widget %s: %s", folder.name, error)
            continue
        except wire.InputError as error:
            # Keep a copied TypeScript folder visible so the compile message is not lost.
            log.warning("Custom widget %s: %s", folder.name, error)
        plugins.append(listing)
    return plugins


def plugin_script(root: Path, plugin_id: str) -> str:
    """The plugin's entry script; LookupError for unknown or unsafe ids and missing files."""
    if not PLUGIN_ID.fullmatch(plugin_id):
        raise LookupError(plugin_id)
    try:
        manifest = _manifest(root, plugin_id)
    except ValueError, OSError:
        raise LookupError(plugin_id) from None
    source = _inside(root, root / plugin_id / manifest["entry"])
    if source is None or source.stat().st_size > SCRIPT_BYTES:
        raise LookupError(plugin_id)
    text = source.read_text(encoding="utf-8")
    if not needs_compile(manifest["entry"]):
        return text
    compiled = root / plugin_id / COMPILED
    if not compiled.is_file() or compiled.stat().st_mtime < source.stat().st_mtime:
        compiled.write_text(compile_widget(text, manifest["entry"]), encoding="utf-8")
    ready = _inside(root, compiled)
    if ready is None or ready.stat().st_size > SCRIPT_BYTES:
        raise LookupError(plugin_id)
    return ready.read_text(encoding="utf-8")


def _safe_name(name: Any) -> str:
    if (
        not isinstance(name, str)
        or not _FILE_NAME.fullmatch(name)
        or "/" in name
        or "\\" in name
        or ".." in name
    ):
        raise wire.InputError("Widget files must be plain names inside the widget folder")
    return name


def install_plugin(root: Path, payload: Any) -> dict[str, Any]:
    """Validate and write one widget folder. Rejects path traversal, extra files and oversized uploads."""
    if not isinstance(payload, dict) or not isinstance(payload.get("files"), dict):
        raise wire.InputError("Upload a widget folder as a files map")
    files = payload["files"]
    if not files or len(files) > 4:
        raise wire.InputError("A widget upload holds a manifest and one script")
    named = {_safe_name(name): body for name, body in files.items()}
    if "manifest.json" not in named:
        raise wire.InputError("A widget folder needs manifest.json")
    manifest_text = named["manifest.json"]
    if not isinstance(manifest_text, str) or len(manifest_text.encode("utf-8")) > MANIFEST_BYTES:
        raise wire.InputError("Manifest must be text up to 64 KB")
    try:
        raw = wire.loads(manifest_text)
    except ValueError:
        raise wire.InputError("Manifest must be JSON") from None
    folder = raw.get("id") if isinstance(raw, dict) else None
    if not isinstance(folder, str) or not PLUGIN_ID.fullmatch(folder):
        raise wire.InputError("Manifest id must be a lowercase folder name")
    if folder in card_kinds():
        raise wire.InputError("Widget id cannot match a built-in kind")
    listing = parse_manifest(raw, folder)
    entry = listing["entry"]
    if set(named) - {"manifest.json", entry}:
        raise wire.InputError("A widget folder may only hold manifest.json and its entry script")
    script = named.get(entry)
    if not isinstance(script, str) or len(script.encode("utf-8")) > SCRIPT_BYTES:
        raise wire.InputError("Widget script must be text up to 512 KB")
    root.mkdir(parents=True, exist_ok=True)
    target = (root / folder).resolve()
    if not target.is_relative_to(root.resolve()):
        raise wire.InputError("Widget files must be plain names inside the widget folder")
    staging = root / f".install-{folder}"
    if staging.exists():
        shutil.rmtree(staging)
    staging.mkdir()
    try:
        (staging / "manifest.json").write_text(manifest_text, encoding="utf-8")
        (staging / entry).write_text(script, encoding="utf-8")
        parse_manifest(wire.loads((staging / "manifest.json").read_text(encoding="utf-8")), folder)
        if needs_compile(entry):
            write_compiled(staging, entry, script)
        if target.exists():
            shutil.rmtree(target)
        staging.replace(target)
    except Exception:
        if staging.exists():
            shutil.rmtree(staging)
        raise
    return listing

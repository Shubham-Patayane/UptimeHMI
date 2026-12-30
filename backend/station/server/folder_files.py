"""The files of a project folder: how a project is written there and read back."""

import contextlib
import hashlib
import json
import os
import tempfile
from collections.abc import Iterable, Iterator
from pathlib import Path
from typing import Any

from station.core import wire
from station.core.project import parse_project
from station.core.wire import SAVE_LIMIT, InputError
from station.widgets.compile import COMPILED
from station.widgets.custom import MANIFEST_BYTES, SCRIPT_BYTES
from station.widgets.manifest import parse_manifest
from station.widgets.screens import PLUGIN_ID

PROJECT_FILE = "project.json"


_WIDGET_FILES = (".json", ".js", ".ts", ".tsx")


_PATH_LIMIT = 400


# Relative path -> text with "\n" line ends; Git may turn those into "\r\n" on Windows.
Files = dict[str, str]


def render(project: dict[str, Any]) -> str:
    """One value per line, so a change shows as a small difference."""
    return json.dumps(project, indent=2, ensure_ascii=False, allow_nan=False) + "\n"


def _read(file: Path, limit: int) -> str:
    if file.stat().st_size > limit:
        raise InputError(f"{file.name} is too large")
    try:
        return file.read_bytes().decode("utf-8-sig").replace("\r\n", "\n")
    except UnicodeDecodeError:
        raise InputError(f"{file.name} is not a UTF-8 text file") from None


def _widget_files(root: Path) -> Iterator[Path]:
    if not root.is_dir():
        return
    for folder in sorted(root.iterdir()):
        if not PLUGIN_ID.fullmatch(folder.name) or folder.is_symlink():
            continue
        # Without a manifest it is no widget, but something else a repository calls "widgets".
        if (folder / "manifest.json").is_file():
            for file in sorted(folder.iterdir()):
                if (
                    file.suffix in _WIDGET_FILES
                    and file.name != COMPILED
                    and file.is_file()
                    and not file.is_symlink()
                ):
                    yield file


def widgets_mark(root: Path) -> str:
    """Changes when a widget file does, without reading them all."""
    found = [
        (str(file), (held := file.stat()).st_mtime_ns, held.st_size) for file in _widget_files(root)
    ]
    return hashlib.sha256(repr(found).encode()).hexdigest()


def read_widgets(root: Path) -> Files:
    return {
        f"widgets/{file.parent.name}/{file.name}": _read(file, max(MANIFEST_BYTES, SCRIPT_BYTES))
        for file in _widget_files(root)
    }


def read_folder(folder: Path) -> Files:
    """What the folder holds of a project. Other files, such as a README, are not looked at."""
    if not folder.is_dir():
        raise InputError("The server cannot find this folder")
    files = read_widgets(folder / "widgets")
    if (folder / PROJECT_FILE).is_file():
        files[PROJECT_FILE] = _read(folder / PROJECT_FILE, SAVE_LIMIT)
    return files


def _mark(files: Files) -> str:
    return hashlib.sha256(wire.dumps(sorted(files.items())).encode()).hexdigest()


def parse_files(files: Files) -> dict[str, Any]:
    """The project in the folder, checked like one an engineer publishes, and its widgets too."""
    try:
        raw = wire.loads(files[PROJECT_FILE])
    except KeyError:
        raise InputError(f"The folder holds no {PROJECT_FILE}") from None
    except ValueError as error:
        hint = " It holds an unfinished Git merge." if "\n<<<<<<< " in files[PROJECT_FILE] else ""
        raise InputError(f"{PROJECT_FILE} is not valid JSON.{hint} ({error})") from None
    if not isinstance(raw, dict) or not {"name", "layout", "program", "recipes"} <= raw.keys():
        raise InputError(f"{PROJECT_FILE} is not a complete UptimeHMI project")
    project = parse_project(raw)
    for widget in {path.split("/")[1] for path in files if path != PROJECT_FILE}:
        try:
            manifest = parse_manifest(
                wire.loads(files.get(f"widgets/{widget}/manifest.json", "null")), widget
            )
            if f"widgets/{widget}/{manifest['entry']}" not in files:
                raise InputError("its script is missing")
        except (InputError, ValueError) as error:
            raise InputError(f"Widget {widget} in the folder is not usable: {error}") from None
    return project


def _write(root: Path, before: Files, after: Files, ours: Iterable[str]) -> None:
    """Turn `before` into `after` below `root`. A file that is not in `after` is removed only when
    it is one of `ours`: the folder may hold files of other people."""
    for path, text in sorted(after.items(), key=lambda item: item[0] == PROJECT_FILE):
        if before.get(path) == text:
            continue
        file = root / path
        file.parent.mkdir(parents=True, exist_ok=True)
        handle, temporary = tempfile.mkstemp(prefix=".uptimehmi-", suffix=".tmp", dir=file.parent)
        try:
            with os.fdopen(handle, "wb") as out:
                out.write(text.encode("utf-8"))
            os.replace(temporary, file)
        except BaseException:
            with contextlib.suppress(OSError):
                os.unlink(temporary)
            raise
    for path in (before.keys() & set(ours)) - after.keys():
        (root / path).unlink(missing_ok=True)
        if path.endswith("/manifest.json"):
            (root / path).with_name(COMPILED).unlink(missing_ok=True)
        with contextlib.suppress(OSError):
            (root / path).parent.rmdir()


def _place(manager: Any, project_id: str, text: Any) -> Path:
    """The folder an administrator typed, checked. It is a folder of the server PC."""
    if not isinstance(text, str) or len(text) > _PATH_LIMIT or wire.has_control(text):
        raise InputError("Enter the full path of a folder")
    typed = Path(text.strip().strip('"'))
    if not typed.is_absolute():
        raise InputError(
            "Enter the full path of a folder on the server PC, such as D:\\Plants\\Line1"
        )
    folder = typed.resolve()
    data = manager.directory.resolve()
    if folder == Path(folder.anchor) or ".git" in folder.parts:
        raise InputError("Choose a folder made for this project")
    if folder.is_relative_to(data) or data.is_relative_to(folder):
        raise InputError("Choose a folder outside the data folder of UptimeHMI")
    for other, held in manager.folders.held.items():
        if other != project_id and Path(held["folder"]) == folder:
            raise InputError(f"Project {other} already uses this folder")
    if not folder.exists():
        if not folder.parent.is_dir():
            raise InputError("The server cannot find this folder")
        folder.mkdir()
    if not folder.is_dir():
        raise InputError("This is a file. Enter the path of a folder.")
    return folder


def copy_widgets(files: Files, target: Path) -> None:
    _write(target, {}, {path: text for path, text in files.items() if path != PROJECT_FILE}, ())

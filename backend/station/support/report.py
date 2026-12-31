"""Puts a problem report together: one ZIP file with a summary and the end of each log."""

import io
import os
import platform
import shutil
import zipfile
from collections.abc import Iterable, Mapping
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from station.paths import is_packaged
from station.storage.files import load_json
from station.support.private import project_folders, scrubber
from station.version import VERSION

ISSUE_URL = (
    f"https://github.com/UptimeHMI/UptimeHMI/issues/new?template=problem.yml&version={VERSION}"
)
LOG_BYTES = 1024 * 1024

_INTRO = """UptimeHMI problem report

Look through these files before you share them. Passwords, keys, addresses and the names of users,
PCs and projects that UptimeHMI knows were replaced, for example with user-1. Other text, such as
tag names, is still here.
"""


def file_name() -> str:
    return f"uptimehmi-problem-report-{datetime.now():%Y-%m-%d-%H%M}.zip"


def _end_of(file: Path) -> str:
    with file.open("rb") as log:
        size = log.seek(0, os.SEEK_END)
        log.seek(max(0, size - LOG_BYTES))
        text = log.read().decode("utf-8", "replace")
    if size <= LOG_BYTES:
        return text
    # The first line is cut off, and could hold the second half of something private.
    return f"(only the last part of {size // 1024} KB)\n" + text.partition("\n")[2]


def _pc(base: Path) -> Iterable[str]:
    yield f"Created: {datetime.now(UTC):%Y-%m-%d %H:%M} UTC"
    yield f"UptimeHMI: {VERSION}, {'packaged app' if is_packaged() else 'from source'}"
    yield f"System: {platform.platform()}, {os.cpu_count()} processors"
    yield f"Python: {platform.python_version()}"
    yield f"Free disk space: {shutil.disk_usage(base).free // 1024**3} GB"


def _server(base: Path, addresses: Iterable[str]) -> Iterable[str]:
    config = load_json(base / "server" / "server.json")
    if not config:
        yield "Server: not set up in the start window"
        return
    host = str(config.get("host"))
    where = "only this PC"
    if not host.startswith("127."):
        here = host in addresses
        where = "an address of this PC" if here else "an address this PC does not have now"
    yield f"Server: port {config.get('port')}, on {where}"


def _projects(base: Path, listed: Iterable[Mapping[str, Any]] | None) -> Iterable[str]:
    if listed is None:
        for folder in project_folders(base):
            database = folder / "station.sqlite"
            size = f"{database.stat().st_size // 1024} KB" if database.is_file() else "no database"
            yield f"Project {folder.name}: {size}"
        return
    for project in listed:
        error = f", {project['error']}" if project.get("error") else ""
        yield (
            f"Project {project['id']}: {project['state']}, {project['pages']} pages, "
            f"{project['tags']} tags{error}"
        )
        for plc in project["plcs"]:
            yield f"  PLC over {plc['kind']}: {plc['state']}, {plc['tags']} tags"


def problem_report(
    base: Path,
    *,
    addresses: Iterable[str] = (),
    listed: Iterable[Mapping[str, Any]] | None = None,
    parts: Iterable[str] = (),
) -> bytes:
    """`listed` is what the server knows about its projects, `parts` what the start window knows
    about the programs it started."""
    clean = scrubber(base)
    logs = sorted((base / "logs").glob("*.log"))
    lines = [*_pc(base), *_server(base, addresses), *parts, *_projects(base, listed)]
    if not logs:
        lines.append("Logs: none. Only the start window writes log files")
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as archive:
        archive.writestr("report.txt", _INTRO + "\n" + clean("\n".join(lines)) + "\n")
        for file in logs:
            try:
                text = _end_of(file)
            except OSError as error:
                text = f"Cannot read this log: {error}"
            archive.writestr(f"logs/{file.name}", clean(text))
    return out.getvalue()

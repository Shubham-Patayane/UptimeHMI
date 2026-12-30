"""The audit head of a file database, kept in a small file next to it.

Someone who removes entries from the end of the audit trail would have to change this file too."""

import os
import threading
import time
from pathlib import Path
from typing import Any

from station.core.wire import dumps, loads


def sidecar_path(path: str) -> Path | None:
    return None if path == ":memory:" else Path(f"{path}.audit-head")


def read_sidecar(path: str) -> dict[str, Any] | None:
    file = sidecar_path(path)
    if file is None or not file.is_file():
        return None
    try:
        held = loads(file.read_text(encoding="utf-8"))
    except OSError, ValueError:
        return {"seq": -1, "hash": "", "entries": -1}
    if (
        not isinstance(held, dict)
        or not isinstance(held.get("seq"), int)
        or not isinstance(held.get("hash"), str)
        or not isinstance(held.get("entries"), int)
    ):
        return {"seq": -1, "hash": "", "entries": -1}
    return held


def write_sidecar(path: str, seq: int, digest: str, entries: int) -> None:
    file = sidecar_path(path)
    if file is None:
        return
    # The projects server and the station both write this file, so each uses a temporary name of its own.
    tmp = file.with_name(f"{file.name}.{os.getpid()}-{threading.get_ident()}.tmp")
    try:
        tmp.write_text(dumps({"seq": seq, "hash": digest, "entries": entries}), encoding="utf-8")
        _replace(tmp, file)
    finally:
        tmp.unlink(missing_ok=True)


def _replace(tmp: Path, file: Path) -> None:
    """Windows can deny the replace while another reader still holds the sidecar."""
    for attempt in range(8):
        try:
            tmp.replace(file)
            return
        except PermissionError:
            if attempt == 7:
                raise
            time.sleep(0.01 * (attempt + 1))

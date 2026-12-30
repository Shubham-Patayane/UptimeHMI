"""Rows client PCs send to the server: checked, written once and confirmed."""

import asyncio
import contextlib
import json
from collections.abc import AsyncIterator
from pathlib import Path
from typing import Any

from station.core import wire
from station.core.wire import InputError
from station.datalog.config import _TAG, FORMATS, MAX_TAGS, ROTATIONS
from station.datalog.writers import Sink


def _value(value: Any) -> bool:
    return value is None or isinstance(value, bool) or wire.is_finite(value)


def parse_upload(body: Any) -> list[dict[str, Any]]:
    """Synced chunks: `{"chunks": [{"seq", "tags", "rows": [[ts, [values]]], "formats", "rotation"}]}`."""
    chunks = wire.field(body, "chunks")
    if not isinstance(chunks, list) or not chunks or len(chunks) > 500:
        raise InputError("Invalid upload")
    previous = 0
    for chunk in chunks:
        seq, tags, rows = (
            wire.field(chunk, "seq"),
            wire.field(chunk, "tags"),
            wire.field(chunk, "rows"),
        )
        formats, rotation = wire.field(chunk, "formats"), wire.field(chunk, "rotation")
        if (
            not wire.is_safe_integer(seq)
            or seq <= previous
            or not isinstance(tags, list)
            or not tags
            or len(tags) > MAX_TAGS
            or any(not isinstance(t, str) or not _TAG.fullmatch(t) for t in tags)
            or not isinstance(formats, list)
            or not formats
            or any(f not in FORMATS for f in formats)
            or isinstance(rotation, bool)
            or rotation not in ROTATIONS
            or not isinstance(rows, list)
        ):
            raise InputError("Invalid upload")
        for row in rows:
            extra = isinstance(row, list) and len(row) == 4
            if (
                not isinstance(row, list)
                or len(row) not in (2, 4)
                or not wire.is_safe_integer(row[0])
                or row[0] < 0
                or not isinstance(row[1], list)
                or len(row[1]) != len(tags)
                or not all(map(_value, row[1]))
            ):
                raise InputError("Invalid upload")
            if extra and (
                not isinstance(row[2], list)
                or not isinstance(row[3], list)
                or len(row[2]) != len(tags)
                or len(row[3]) != len(tags)
                or any(
                    item is not None and (not isinstance(item, str) or len(item) > 64)
                    for item in row[2]
                )
                or any(item is not None and not wire.is_safe_integer(item) for item in row[3])
            ):
                raise InputError("Invalid upload")
        previous = seq
    return chunks


class SyncedLogs:
    """Synced data per project and client, written with the client's own formats and rotation."""

    def __init__(self, projects: Path) -> None:
        self.projects = projects
        self._sinks: dict[tuple[str, str], Sink] = {}
        self._locks: dict[tuple[str, str], asyncio.Lock] = {}

    def folder(self, project: str, client: str) -> Path:
        return self.projects / project / "datalog" / client

    def _accept(self, project: str, client: str, chunks: list[dict[str, Any]]) -> int:
        folder = self.folder(project, client)
        if not (self.projects / project).is_dir():
            raise FileNotFoundError("The project was deleted")
        folder.mkdir(parents=True, exist_ok=True)
        state_file = folder / "state.json"
        try:
            done = int(json.loads(state_file.read_text(encoding="utf-8"))["seq"])
        except OSError, ValueError, KeyError, TypeError:
            done = 0
        key = (project, client)
        for chunk in chunks:
            if chunk["seq"] <= done:
                continue
            sink = self._sinks.get(key)
            if (
                sink is None
                or sink.formats != chunk["formats"]
                or sink.rotation != chunk["rotation"]
            ):
                if sink:
                    sink.close()
                sink = self._sinks[key] = Sink(folder, project, chunk["formats"], chunk["rotation"])
            sink.write(chunk["tags"], [tuple(row) for row in chunk["rows"]])
            done = chunk["seq"]
        temporary = state_file.with_suffix(".tmp")
        temporary.write_text(json.dumps({"seq": done}), encoding="utf-8")
        temporary.replace(state_file)
        return done

    async def accept(self, project: str, client: str, chunks: list[dict[str, Any]]) -> int:
        lock = self._locks.setdefault((project, client), asyncio.Lock())
        async with lock:
            return await asyncio.to_thread(self._accept, project, client, chunks)

    @contextlib.asynccontextmanager
    async def closed(self, project: str) -> AsyncIterator[None]:
        """Hold the project's files closed. The next accepted rows open them again."""
        async with contextlib.AsyncExitStack() as stack:
            for key, lock in list(self._locks.items()):
                if key[0] == project:
                    await stack.enter_async_context(lock)
                    if sink := self._sinks.pop(key, None):
                        sink.close()
            yield

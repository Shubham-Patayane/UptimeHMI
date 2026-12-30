"""The 1 Hz samples of a station, written in small batches."""

import threading
from collections.abc import Callable
from contextlib import AbstractContextManager
from typing import Any

from station.core.wire import MAX_SAFE_INTEGER

BATCH = 4


class SampleBuffer:
    """Historian that holds a few snapshots and flushes them together. Queries flush first so
    trends stay current."""

    def __init__(self, store: Any, transaction: Callable[[], AbstractContextManager[None]]) -> None:
        self._store = store
        self._transaction = transaction
        self._held: list[tuple[int, dict[str, Any], dict[str, Any] | None]] = []
        #: Held by the journal for a whole sample, so a query cannot flush in the middle of one.
        self.lock = threading.Lock()

    def hold(self, at: int, values: dict[str, Any], quality: dict[str, Any] | None) -> None:
        """Keep one snapshot. The caller has the lock and an open transaction."""
        # Copy now: callers may pass a live dict that the simulator mutates before flush.
        marks = None
        if quality is not None:
            marks = {
                tag: dict(mark) if isinstance(mark, dict) else mark for tag, mark in quality.items()
            }
        self._held.append((at, dict(values), marks))
        if len(self._held) >= BATCH:
            self.write_held()

    def write_held(self) -> None:
        if not self._held:
            return
        rows, self._held = self._held, []
        self._store.write_batch(rows)

    def drop_before(self, cutoff: int) -> None:
        """Forget older samples. The caller has the lock or an open transaction."""
        self.write_held()
        self._store.retention(cutoff)

    def flush(self) -> None:
        with self.lock:
            with self._transaction():
                self.write_held()

    def write(self, at: int, values: dict[str, Any], quality: dict[str, Any] | None = None) -> None:
        self._store.write(at, values, quality)

    def write_batch(self, rows: list[tuple[int, dict[str, Any], dict[str, Any] | None]]) -> None:
        self._store.write_batch(rows)

    def query(self, since: int, limit: int, end: int = MAX_SAFE_INTEGER) -> list[dict[str, Any]]:
        self.flush()
        return self._store.query(since, limit, end)

    def window(self, start: int, end: int) -> list[dict[str, Any]]:
        self.flush()
        return self._store.window(start, end)

    def retention(self, cutoff: int) -> None:
        self.flush()
        with self.lock:
            self._store.retention(cutoff)

    def status(self) -> dict[str, Any]:
        return self._store.status()

"""Samples in the project's own SQLite database: the default, without any extra service."""

from typing import Any

from station.core import wire
from station.core.wire import MAX_SAFE_INTEGER, dumps, loads


class SqliteHistorian:
    def __init__(self, db: Any) -> None:
        self._db = db

    def write(self, at: int, values: dict[str, Any], quality: dict[str, Any] | None = None) -> None:
        self.write_batch([(at, values, quality)])

    def write_batch(self, rows: list[tuple[int, dict[str, Any], dict[str, Any] | None]]) -> None:
        packed = [
            (at, dumps(values), dumps(quality) if quality is not None else None)
            for at, values, quality in rows
        ]
        if not packed:
            return
        self._db.executemany("INSERT INTO samples (at, payload, quality) VALUES (?, ?, ?)", packed)

    def query(self, since: int, limit: int, end: int = MAX_SAFE_INTEGER) -> list[dict[str, Any]]:
        if not wire.is_safe_integer(limit) or limit <= 0:
            return []
        rows = self._db.execute(
            "SELECT at, payload, quality FROM samples WHERE at >= ? AND at <= ? ORDER BY at DESC, rowid DESC LIMIT ?",
            (since, end, limit),
        ).fetchall()
        samples = []
        for row in reversed(rows):
            sample = {"at": row["at"], "values": loads(row["payload"])}
            if row["quality"]:
                sample["quality"] = loads(row["quality"])
            samples.append(sample)
        return samples

    def window(self, start: int, end: int) -> list[dict[str, Any]]:
        rows = self._db.execute(
            "SELECT at, payload, quality FROM samples WHERE at >= ? AND at <= ? ORDER BY at, rowid",
            (start, end),
        ).fetchall()
        samples = []
        for row in rows:
            sample = {"at": row["at"], "values": loads(row["payload"])}
            if row["quality"]:
                sample["quality"] = loads(row["quality"])
            samples.append(sample)
        return samples

    def retention(self, cutoff: int) -> None:
        self._db.execute("DELETE FROM samples WHERE at < ?", (cutoff,))

    def status(self) -> dict[str, Any]:
        return {"backend": "sqlite", "ok": True, "message": "SQLite"}

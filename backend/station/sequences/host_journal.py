"""Local sequence-host activity kept until the projects server accepts it."""

from __future__ import annotations

import threading
from pathlib import Path
from typing import Any

from station.core import wire
from station.storage.queue import open_queue

_KEEP_SENT_MS = 30 * 24 * 3600_000


class LocalJournal:
    """Start, stop, step failures and PLC writes of runs on this PC, kept until the server accepted them."""

    def __init__(self, path: Path) -> None:
        self._lock = threading.Lock()
        self._db = open_queue(
            path,
            "CREATE TABLE IF NOT EXISTS entries (seq INTEGER PRIMARY KEY AUTOINCREMENT, "
            "project TEXT NOT NULL, at INTEGER NOT NULL, actor TEXT NOT NULL, action TEXT NOT NULL, "
            "detail TEXT NOT NULL, sent INTEGER NOT NULL DEFAULT 0)",
        )

    def add(self, project: str, actor: str, action: str, detail: str) -> None:
        with self._lock:
            self._db.execute(
                "INSERT INTO entries (project, at, actor, action, detail) VALUES (?, ?, ?, ?, ?)",
                (project, wire.now(), actor[:80], action[:120], detail[:400]),
            )

    def unsent(self, project: str, limit: int = 100) -> list[dict[str, Any]]:
        with self._lock:
            rows = self._db.execute(
                "SELECT seq, at, actor, action, detail FROM entries WHERE project = ? AND sent = 0 "
                "ORDER BY seq LIMIT ?",
                (project, limit),
            ).fetchall()
        return [
            {"seq": seq, "at": at, "actor": actor, "action": action, "detail": detail}
            for seq, at, actor, action, detail in rows
        ]

    def projects(self) -> list[str]:
        with self._lock:
            return [
                row[0]
                for row in self._db.execute("SELECT DISTINCT project FROM entries WHERE sent = 0")
            ]

    def confirm(self, project: str, upto: int) -> None:
        with self._lock:
            self._db.execute(
                "UPDATE entries SET sent = 1 WHERE project = ? AND seq <= ?", (project, upto)
            )
            self._db.execute(
                "DELETE FROM entries WHERE sent = 1 AND at < ?", (wire.now() - _KEEP_SENT_MS,)
            )

    def pending(self, project: str) -> int:
        with self._lock:
            return self._db.execute(
                "SELECT COUNT(*) FROM entries WHERE project = ? AND sent = 0", (project,)
            ).fetchone()[0]

    def recent(self, project: str, limit: int = 30) -> list[dict[str, Any]]:
        with self._lock:
            rows = self._db.execute(
                "SELECT at, actor, action, detail, sent FROM entries WHERE project = ? ORDER BY seq DESC LIMIT ?",
                (project, limit),
            ).fetchall()
        return [
            {"at": at, "actor": actor, "action": action, "detail": detail, "sent": bool(sent)}
            for at, actor, action, detail, sent in rows
        ]

    def close(self) -> None:
        with self._lock:
            self._db.close()

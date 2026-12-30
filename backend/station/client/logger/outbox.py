"""Rows waiting for the server, kept on disk so a restart or outage loses nothing."""

import json
import threading
from pathlib import Path
from typing import Any

from station.datalog import Row
from station.storage.queue import open_queue


class Outbox:
    """Rows waiting for the server, kept on disk so a restart or outage loses nothing."""

    def __init__(self, path: Path) -> None:
        self._lock = threading.Lock()
        self._db = open_queue(
            path,
            "CREATE TABLE IF NOT EXISTS outbox "
            "(seq INTEGER PRIMARY KEY AUTOINCREMENT, key TEXT NOT NULL, body TEXT NOT NULL)",
        )

    def add(self, key: str, config: dict[str, Any], rows: list[Row]) -> None:
        body = json.dumps(
            {
                "tags": config["tags"],
                "rows": rows,
                "formats": config["formats"],
                "rotation": config["rotation"],
            },
            separators=(",", ":"),
        )
        with self._lock:
            self._db.execute("INSERT INTO outbox (key, body) VALUES (?, ?)", (key, body))

    def take(self, key: str, limit: int = 60) -> list[dict[str, Any]]:
        with self._lock:
            found = self._db.execute(
                "SELECT seq, body FROM outbox WHERE key = ? ORDER BY seq LIMIT ?", (key, limit)
            ).fetchall()
        return [{"seq": seq, **json.loads(body)} for seq, body in found]

    def confirm(self, key: str, upto: int) -> None:
        with self._lock:
            self._db.execute("DELETE FROM outbox WHERE key = ? AND seq <= ?", (key, upto))

    def drop(self, key: str) -> None:
        self.confirm(key, 2**62)

    def pending(self, key: str) -> int:
        with self._lock:
            return self._db.execute("SELECT COUNT(*) FROM outbox WHERE key = ?", (key,)).fetchone()[
                0
            ]

    def close(self) -> None:
        with self._lock:
            self._db.close()

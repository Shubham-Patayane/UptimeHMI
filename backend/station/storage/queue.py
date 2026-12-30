"""The small database files in which a client PC keeps what the server has not confirmed yet."""

import sqlite3
from pathlib import Path


def open_queue(path: Path, table: str) -> sqlite3.Connection:
    """Open the file, with its folder and its table, for use from several threads under a lock."""
    path.parent.mkdir(parents=True, exist_ok=True)
    database = sqlite3.connect(path, isolation_level=None, check_same_thread=False, timeout=5)
    database.execute("PRAGMA journal_mode=WAL")
    database.execute(table)
    return database

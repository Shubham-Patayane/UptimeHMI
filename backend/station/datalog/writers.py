"""CSV and SQLite writers, synced archives, grants and sync plans."""

import contextlib
import datetime
import os
import sqlite3
from pathlib import Path
from typing import IO, Any


def iso(ms: int) -> str:
    """ISO 8601 UTC with milliseconds, e.g. 2026-12-21T09:05:00.250Z."""
    moment = datetime.datetime.fromtimestamp(ms // 1000, datetime.UTC)
    return f"{moment:%Y-%m-%dT%H:%M:%S}.{ms % 1000:03d}Z"


def _cell(value: Any) -> str:
    if value is None:
        return ""
    if isinstance(value, bool):
        return "1" if value else "0"
    return repr(value) if isinstance(value, float) else str(value)


# A logged row is `(at, values)` or `(at, values, quality, sourceAt)` so older outbox batches still load.
type Row = tuple[Any, ...]


def _row_parts(row: Row) -> tuple[int, list[Any], list[Any] | None, list[Any] | None]:
    at, values = int(row[0]), list(row[1])
    quality = list(row[2]) if len(row) > 2 and row[2] is not None else None
    stamps = list(row[3]) if len(row) > 3 and row[3] is not None else None
    return at, values, quality, stamps


def _quality_headers(tags: list[str]) -> list[str]:
    return [*(f"{tag}.quality" for tag in tags), *(f"{tag}.sourceAt" for tag in tags)]


class CsvWriter:
    """`timestamp,<tags>` files that start afresh at each UTC rotation boundary or when the signals change.

    Rotation follows the sample timestamps, so the rows themselves are the clock."""

    def __init__(
        self, directory: str | os.PathLike[str], project: str, rotation_minutes: int
    ) -> None:
        self.directory = Path(directory)
        self.project = project
        self.period = rotation_minutes * 60_000
        self.path: Path | None = None
        self._file: IO[str] | None = None
        self._tags: list[str] = []
        self._marks = False
        self._ends = 0

    def _open(self, tags: list[str], at: int, marks: bool) -> None:
        self.close()
        self.directory.mkdir(parents=True, exist_ok=True)
        stamp = f"{datetime.datetime.fromtimestamp(at // 1000, datetime.UTC):%Y%m%d_%H%M%S}"
        path = self.directory / f"{self.project}_{stamp}.csv"
        copy = 1
        while path.exists():
            copy += 1
            path = self.directory / f"{self.project}_{stamp}_{copy}.csv"
        self._file = open(path, "x", encoding="utf-8", newline="")
        header = ["timestamp", *tags, *(_quality_headers(tags) if marks else [])]
        self._file.write(",".join(header) + "\r\n")
        self.path, self._tags, self._marks = path, list(tags), marks
        self._ends = at - at % self.period + self.period

    def write(self, tags: list[str], rows: list[Row]) -> None:
        for row in rows:
            at, values, quality, stamps = _row_parts(row)
            marks = quality is not None or stamps is not None
            if self._file is None or at >= self._ends or tags != self._tags or marks != self._marks:
                self._open(tags, at, marks)
            assert self._file is not None
            cells = [iso(at), *map(_cell, values)]
            if marks:
                held = quality if quality is not None else [None] * len(tags)
                when = stamps if stamps is not None else [None] * len(tags)
                cells += [
                    *map(_cell, held),
                    *(iso(stamp) if isinstance(stamp, int) else "" for stamp in when),
                ]
            self._file.write(",".join(cells) + "\r\n")

    def flush(self) -> None:
        if self._file:
            self._file.flush()
            os.fsync(self._file.fileno())

    def close(self) -> None:
        if self._file:
            with contextlib.suppress(OSError):
                self.flush()
            self._file.close()
            self._file = None


class SqliteWriter:
    """One database per project: a narrow `samples(ts, tag, value)` table holding real readings only."""

    def __init__(self, directory: str | os.PathLike[str], project: str) -> None:
        Path(directory).mkdir(parents=True, exist_ok=True)
        self.path = Path(directory) / f"{project}.sqlite"
        self._db = sqlite3.connect(
            self.path, isolation_level=None, check_same_thread=False, timeout=5
        )
        self._db.execute("PRAGMA journal_mode=WAL")
        self._db.execute("PRAGMA synchronous=NORMAL")
        self._db.execute(
            "CREATE TABLE IF NOT EXISTS samples (ts INTEGER NOT NULL, tag TEXT NOT NULL, value NUMERIC)"
        )
        columns = {row[1] for row in self._db.execute("PRAGMA table_info(samples)")}
        if "quality" not in columns:
            self._db.execute("ALTER TABLE samples ADD COLUMN quality TEXT")
        if "sourceAt" not in columns:
            self._db.execute("ALTER TABLE samples ADD COLUMN sourceAt INTEGER")
        self._db.execute("CREATE INDEX IF NOT EXISTS samples_ts ON samples (ts)")
        self._db.execute("CREATE INDEX IF NOT EXISTS samples_tag_ts ON samples (tag, ts)")

    def write(self, tags: list[str], rows: list[Row]) -> None:
        items = []
        for row in rows:
            at, values, quality, stamps = _row_parts(row)
            for index, (tag, value) in enumerate(zip(tags, values, strict=True)):
                if value is None:
                    continue
                mark = None if quality is None else quality[index]
                stamp = None if stamps is None else stamps[index]
                items.append(
                    (at, tag, int(value) if isinstance(value, bool) else value, mark, stamp)
                )
        if not items:
            return
        try:
            self._db.execute("BEGIN")
            self._db.executemany(
                "INSERT INTO samples (ts, tag, value, quality, sourceAt) VALUES (?, ?, ?, ?, ?)",
                items,
            )
            self._db.execute("COMMIT")
        except sqlite3.Error as error:
            with contextlib.suppress(sqlite3.Error):
                self._db.execute("ROLLBACK")
            raise OSError(str(error)) from None

    def flush(self) -> None:
        pass

    def close(self) -> None:
        self._db.close()


class Sink:
    """The chosen formats behind one interface. Disk problems surface as OSError."""

    def __init__(
        self, directory: str | os.PathLike[str], project: str, formats: list[str], rotation: int
    ) -> None:
        self.formats, self.rotation = list(formats), rotation
        self.csv = CsvWriter(directory, project, rotation) if "csv" in formats else None
        try:
            self.sqlite = SqliteWriter(directory, project) if "sqlite" in formats else None
        except sqlite3.Error as error:
            raise OSError(str(error)) from None

    def write(self, tags: list[str], rows: list[Row]) -> None:
        for writer in (self.csv, self.sqlite):
            if writer:
                writer.write(tags, rows)
                writer.flush()

    def close(self) -> None:
        for writer in (self.csv, self.sqlite):
            if writer:
                with contextlib.suppress(OSError, sqlite3.Error):
                    writer.close()

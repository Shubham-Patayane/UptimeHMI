"""Samples in TimescaleDB or plain Postgres."""

from datetime import UTC, datetime
from typing import Any

from station.core import wire
from station.core.wire import MAX_SAFE_INTEGER, dumps, loads


def _sample(stamp: Any, payload: Any, quality: Any) -> dict[str, Any]:
    """One stored row; the driver answers with parsed or plain JSON."""
    at = int(stamp.timestamp() * 1000) if hasattr(stamp, "timestamp") else int(stamp)
    sample = {"at": at, "values": payload if isinstance(payload, dict) else loads(payload)}
    if quality:
        sample["quality"] = quality if isinstance(quality, dict) else loads(quality)
    return sample


class TimescaleHistorian:
    """Optional Timescale/Postgres store. `connect` is injected in tests."""

    def __init__(self, dsn: str, connect: Any | None = None) -> None:
        self.dsn = dsn
        self._connect = connect
        self._db = None
        self._error = ""
        self._open()

    def _open(self) -> None:
        try:
            if self._connect is None:
                import psycopg

                self._db = psycopg.connect(self.dsn, autocommit=True)
            else:
                self._db = self._connect(self.dsn)
            self._db.execute(
                "CREATE TABLE IF NOT EXISTS uptime_hmi_samples ("
                "at TIMESTAMPTZ NOT NULL, payload JSONB NOT NULL, quality JSONB)"
            )
            with_hypertable = getattr(self._db, "execute", None)
            if with_hypertable:
                try:
                    self._db.execute(
                        "SELECT create_hypertable('uptime_hmi_samples', 'at', if_not_exists => TRUE)"
                    )
                except Exception:
                    # Plain Postgres still stores samples; Timescale just will not partition them.
                    pass
            self._error = ""
        except Exception as error:
            self._db = None
            self._error = str(error) or error.__class__.__name__

    @property
    def ready(self) -> bool:
        return self._db is not None and not self._error

    def write(self, at: int, values: dict[str, Any], quality: dict[str, Any] | None = None) -> None:
        self.write_batch([(at, values, quality)])

    def write_batch(self, rows: list[tuple[int, dict[str, Any], dict[str, Any] | None]]) -> None:
        if not self.ready:
            raise RuntimeError(self._error or "TimescaleDB is not connected")
        for at, values, quality in rows:
            stamp = datetime.fromtimestamp(at / 1000, UTC)
            self._db.execute(
                "INSERT INTO uptime_hmi_samples (at, payload, quality) VALUES (%s, %s::jsonb, %s::jsonb)",
                (stamp, dumps(values), dumps(quality) if quality is not None else None),
            )

    def query(self, since: int, limit: int, end: int = MAX_SAFE_INTEGER) -> list[dict[str, Any]]:
        if not self.ready:
            raise RuntimeError(self._error or "TimescaleDB is not connected")
        if not wire.is_safe_integer(limit) or limit <= 0:
            return []
        rows = self._db.execute(
            "SELECT at, payload, quality FROM uptime_hmi_samples WHERE at >= %s AND at <= %s ORDER BY at DESC LIMIT %s",
            (
                datetime.fromtimestamp(since / 1000, UTC),
                datetime.fromtimestamp(end / 1000, UTC),
                limit,
            ),
        ).fetchall()
        return [_sample(*row) for row in reversed(list(rows))]

    def window(self, start: int, end: int) -> list[dict[str, Any]]:
        if not self.ready:
            raise RuntimeError(self._error or "TimescaleDB is not connected")
        rows = self._db.execute(
            "SELECT at, payload, quality FROM uptime_hmi_samples WHERE at >= %s AND at <= %s ORDER BY at",
            (datetime.fromtimestamp(start / 1000, UTC), datetime.fromtimestamp(end / 1000, UTC)),
        ).fetchall()
        return [_sample(*row) for row in rows]

    def retention(self, cutoff: int) -> None:
        if not self.ready:
            return
        self._db.execute(
            "DELETE FROM uptime_hmi_samples WHERE at < %s",
            (datetime.fromtimestamp(cutoff / 1000, UTC),),
        )

    def status(self) -> dict[str, Any]:
        if self.ready:
            return {"backend": "timescale", "ok": True, "message": "TimescaleDB"}
        return {
            "backend": "sqlite",
            "ok": False,
            "message": f"TimescaleDB unavailable: {self._error}",
        }

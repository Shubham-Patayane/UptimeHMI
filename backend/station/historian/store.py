"""The sample store a station uses: SQLite, with an optional copy in another database.

SQLite is the default and needs no extra service. TimescaleDB is optional: it is used only when
`UPTIME_HMI_TIMESCALE_DSN` is set, the driver is installed and the server answers. InfluxDB is
optional in the same way when `UPTIME_HMI_INFLUX_URL` is set. A missing driver or unreachable
server leaves the station on SQLite and reports why the remote store is idle.
"""

import logging
import os
from typing import Any

from station.core.wire import MAX_SAFE_INTEGER
from station.historian.influx import InfluxHistorian
from station.historian.sqlite import SqliteHistorian
from station.historian.timescale import TimescaleHistorian

log = logging.getLogger("uptime_hmi")


class FallbackHistorian:
    """Writes SQLite always. Remote stores keep an external copy; queries read SQLite."""

    def __init__(
        self,
        sqlite: SqliteHistorian,
        timescale: TimescaleHistorian | None = None,
        influx: InfluxHistorian | None = None,
    ) -> None:
        self.sqlite = sqlite
        self.timescale = timescale
        self.influx = influx

    def _remote(self) -> TimescaleHistorian | InfluxHistorian | None:
        if self.timescale is not None and self.timescale.ready:
            return self.timescale
        if self.influx is not None and self.influx.ready:
            return self.influx
        return None

    def write(self, at: int, values: dict[str, Any], quality: dict[str, Any] | None = None) -> None:
        self.write_batch([(at, values, quality)])

    def write_batch(self, rows: list[tuple[int, dict[str, Any], dict[str, Any] | None]]) -> None:
        self.sqlite.write_batch(rows)
        remote = self._remote()
        if remote is None:
            return
        try:
            remote.write_batch(rows)
        except Exception as error:
            name = "Timescale" if remote is self.timescale else "InfluxDB"
            log.warning("%s write failed; SQLite keeps the sample (%s)", name, error)
            remote._error = str(error)

    def query(self, since: int, limit: int, end: int = MAX_SAFE_INTEGER) -> list[dict[str, Any]]:
        return self.sqlite.query(since, limit, end)

    def window(self, start: int, end: int) -> list[dict[str, Any]]:
        return self.sqlite.window(start, end)

    def retention(self, cutoff: int) -> None:
        self.sqlite.retention(cutoff)
        for remote in (self.timescale, self.influx):
            if remote is None:
                continue
            try:
                remote.retention(cutoff)
            except Exception as error:
                log.warning("Remote retention failed (%s)", error)

    def status(self) -> dict[str, Any]:
        remote = self._remote()
        if remote is not None:
            return remote.status()
        idle = []
        if self.timescale is not None:
            idle.append(self.timescale.status()["message"])
        if self.influx is not None:
            idle.append(self.influx.status()["message"])
        status = self.sqlite.status()
        if idle:
            return {**status, "message": "; ".join(idle)}
        return status


def open_historian(
    db: Any,
    dsn: str | None = None,
    connect: Any | None = None,
    influx_url: str | None = None,
    influx_request: Any | None = None,
) -> FallbackHistorian:
    sqlite = SqliteHistorian(db)
    target = dsn if dsn is not None else os.environ.get("UPTIME_HMI_TIMESCALE_DSN", "")
    remote = None
    if target:
        remote = TimescaleHistorian(target, connect)
        if not remote.ready:
            log.warning("%s", remote.status()["message"])
    influx = None
    url = influx_url if influx_url is not None else os.environ.get("UPTIME_HMI_INFLUX_URL", "")
    if url:
        influx = InfluxHistorian(
            url,
            os.environ.get("UPTIME_HMI_INFLUX_TOKEN", ""),
            os.environ.get("UPTIME_HMI_INFLUX_ORG", ""),
            os.environ.get("UPTIME_HMI_INFLUX_BUCKET", "uptime_hmi"),
            influx_request,
        )
        if not influx.ready:
            log.warning("%s", influx.status()["message"])
    return FallbackHistorian(sqlite, remote, influx)

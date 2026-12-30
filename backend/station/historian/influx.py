"""Samples in InfluxDB 2.x."""

import csv
import io
from datetime import UTC, datetime
from typing import Any

from station.core import wire
from station.core.wire import MAX_SAFE_INTEGER, dumps, loads


def _influx_stamp(at: int) -> str:
    return datetime.fromtimestamp(at / 1000, UTC).isoformat().replace("+00:00", "Z")


def _influx_rows(text: str) -> list[dict[str, Any]]:
    samples: list[dict[str, Any]] = []
    header: list[str] | None = None
    for row in csv.reader(io.StringIO(text)):
        if not row or row[0].startswith("#"):
            header = None
            continue
        if header is None:
            header = row
            continue
        record = dict(zip(header, row, strict=False))
        stamp, payload = record.get("_time"), record.get("_value")
        if not stamp or payload is None:
            continue
        at = int(datetime.fromisoformat(stamp.replace("Z", "+00:00")).timestamp() * 1000)
        body = loads(payload)
        sample: dict[str, Any] = {
            "at": at,
            "values": body["values"] if isinstance(body, dict) else {},
        }
        quality = body.get("quality") if isinstance(body, dict) else None
        if quality:
            sample["quality"] = quality
        samples.append(sample)
    samples.sort(key=lambda item: item["at"])
    return samples


class InfluxHistorian:
    """Optional InfluxDB 2.x store over HTTP. `request` is injected in tests."""

    def __init__(
        self,
        url: str,
        token: str = "",
        org: str = "",
        bucket: str = "",
        request: Any | None = None,
    ) -> None:
        self.url = url.rstrip("/")
        self.token = token
        self.org = org
        self.bucket = bucket
        self._request = request
        self._error = ""
        self._open()

    def _headers(self) -> dict[str, str]:
        headers = {"Content-Type": "text/plain; charset=utf-8"}
        if self.token:
            headers["Authorization"] = f"Token {self.token}"
        return headers

    def _call(self, method: str, path: str, **kwargs: Any) -> Any:
        if self._request is not None:
            return self._request(method, path, **kwargs)
        import httpx

        headers = kwargs.pop("headers", self._headers())
        response = httpx.request(method, f"{self.url}{path}", headers=headers, timeout=4, **kwargs)
        response.raise_for_status()
        return response

    def _open(self) -> None:
        try:
            self._call("GET", "/health")
            self._error = ""
        except Exception as error:
            self._error = str(error) or error.__class__.__name__

    @property
    def ready(self) -> bool:
        return not self._error

    def write(self, at: int, values: dict[str, Any], quality: dict[str, Any] | None = None) -> None:
        self.write_batch([(at, values, quality)])

    def write_batch(self, rows: list[tuple[int, dict[str, Any], dict[str, Any] | None]]) -> None:
        if not self.ready:
            raise RuntimeError(self._error or "InfluxDB is not connected")
        lines = []
        for at, values, quality in rows:
            payload = (
                dumps({"values": values, "quality": quality})
                .replace("\\", "\\\\")
                .replace('"', '\\"')
            )
            lines.append(f'uptime_hmi payload="{payload}" {at * 1_000_000}')
        query = f"/api/v2/write?org={self.org}&bucket={self.bucket}&precision=ns"
        self._call("POST", query, content="\n".join(lines))

    def query(self, since: int, limit: int, end: int = MAX_SAFE_INTEGER) -> list[dict[str, Any]]:
        if not self.ready:
            raise RuntimeError(self._error or "InfluxDB is not connected")
        if not wire.is_safe_integer(limit) or limit <= 0:
            return []
        return self._range(since, end)[-limit:]

    def window(self, start: int, end: int) -> list[dict[str, Any]]:
        if not self.ready:
            raise RuntimeError(self._error or "InfluxDB is not connected")
        return self._range(start, end)

    def _range(self, start: int, end: int) -> list[dict[str, Any]]:
        # Flux range() stop is exclusive, and datetime cannot represent MAX_SAFE_INTEGER.
        begin = "0" if start <= 0 else _influx_stamp(start)
        stop = (
            "now()"
            if end >= MAX_SAFE_INTEGER or end >= 253_402_300_799_000
            else _influx_stamp(end + 1)
        )
        bucket = self.bucket.replace("\\", "\\\\").replace('"', '\\"')
        flux = (
            f'from(bucket: "{bucket}")\n'
            f"  |> range(start: {begin}, stop: {stop})\n"
            '  |> filter(fn: (r) => r._measurement == "uptime_hmi" and r._field == "payload")\n'
            '  |> sort(columns: ["_time"])'
        )
        headers = {
            **self._headers(),
            "Content-Type": "application/vnd.flux",
            "Accept": "application/csv",
        }
        response = self._call(
            "POST", f"/api/v2/query?org={self.org}", content=flux, headers=headers
        )
        text = response if isinstance(response, str) else getattr(response, "text", "")
        samples = []
        for row in _influx_rows(text):
            if start <= row["at"] <= end:
                samples.append(row)
        return samples

    def retention(self, cutoff: int) -> None:
        if not self.ready:
            return
        # Influx delete stop is exclusive, matching SQLite `at < cutoff`.
        headers = {**self._headers(), "Content-Type": "application/json"}
        body = dumps(
            {
                "start": "1970-01-01T00:00:00Z",
                "stop": _influx_stamp(cutoff),
                "predicate": '_measurement="uptime_hmi"',
            }
        )
        self._call(
            "POST",
            f"/api/v2/delete?org={self.org}&bucket={self.bucket}",
            content=body,
            headers=headers,
        )

    def status(self) -> dict[str, Any]:
        if self.ready:
            return {"backend": "influx", "ok": True, "message": "InfluxDB"}
        return {"backend": "sqlite", "ok": False, "message": f"InfluxDB unavailable: {self._error}"}

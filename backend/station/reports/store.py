"""Scheduled report files and the Reports runner."""

import asyncio
import contextlib
import logging
import os
import sqlite3
from collections.abc import Callable
from datetime import tzinfo
from pathlib import Path
from typing import Any

from station.core import wire
from station.historian import Historian, SqliteHistorian, open_historian
from station.reports.parse import _FILE, _MEDIA, next_run, scheduled_range
from station.reports.query import compute
from station.reports.render import render_csv, render_html

log = logging.getLogger("uptime_hmi")


def _write(path: Path, text: str) -> None:
    temporary = path.with_name(f".{path.name}.tmp")
    temporary.write_text(text, encoding="utf-8", newline="")
    os.replace(temporary, path)


class Reports:
    """Runs reports against a station database and keeps the scheduled ones in `folder`.

    Queries run on a worker thread with their own read-only connection, so the station tick and
    1 Hz sampling never wait on a report. An in-memory database (tests) is read on the loop."""

    def __init__(
        self,
        database: str,
        memory_db: sqlite3.Connection | None,
        project: Callable[[], dict[str, Any]],
        folder: Path | None,
        zone: tzinfo | None = None,
        clock: Callable[[], int] = wire.now,
        historian: Historian | None = None,
        flush: Callable[[], None] | None = None,
    ) -> None:
        self._database = database
        self._memory_db = memory_db
        self._project = project
        self.folder = folder
        self.zone = zone
        self._clock = clock
        self._historian = historian
        self._flush = flush
        self._task: asyncio.Task[None] | None = None
        self.due: dict[str, int] = {}
        self._plans: dict[str, str] = {}

    def _compute_file(
        self, report: dict[str, Any], project: dict[str, Any], start: int, end: int, now: int
    ) -> dict[str, Any]:
        db = sqlite3.connect(f"{Path(self._database).resolve().as_uri()}?mode=ro", uri=True)
        db.row_factory = sqlite3.Row
        try:
            return compute(db, report, project, start, end, now, open_historian(db))
        finally:
            db.close()

    async def build(self, report: dict[str, Any], start: int, end: int) -> dict[str, Any]:
        if self._flush is not None:
            self._flush()
        project, now = self._project(), self._clock()
        if self._memory_db is not None:
            historian = (
                self._historian if self._historian is not None else SqliteHistorian(self._memory_db)
            )
            return compute(self._memory_db, report, project, start, end, now, historian)
        return await asyncio.to_thread(self._compute_file, report, project, start, end, now)

    def generated(self) -> list[dict[str, Any]]:
        if self.folder is None or not self.folder.is_dir():
            return []
        names = {report["id"]: report["name"] for report in self._project().get("reports", [])}
        found: dict[tuple[str, int, int], list[str]] = {}
        for file in self.folder.iterdir():
            if match := _FILE.fullmatch(file.name):
                key = (match[1], int(match[2]), int(match[3]))
                found.setdefault(key, []).append(match[4])
        return [
            {
                "report": report_id,
                "name": names.get(report_id, report_id),
                "from": start,
                "to": end,
                "file": f"{report_id}--{start}_{end}",
                "formats": sorted(formats, reverse=True),
            }
            for (report_id, start, end), formats in sorted(
                found.items(), key=lambda item: -item[0][2]
            )
        ]

    def file(self, name: str) -> tuple[Path, str]:
        match = _FILE.fullmatch(name)
        if self.folder is None or match is None or not (self.folder / name).is_file():
            raise LookupError(name)
        return self.folder / name, _MEDIA[match[4]]

    def store(self, report: dict[str, Any], result: dict[str, Any]) -> None:
        assert self.folder is not None
        self.folder.mkdir(parents=True, exist_ok=True)
        stem = f"{report['id']}--{result['from']}_{result['to']}"
        _write(self.folder / f"{stem}.csv", render_csv(result))
        _write(self.folder / f"{stem}.html", render_html(result, self.zone))
        self.prune(report["id"], report["retention"])

    def prune(self, report_id: str, keep: int) -> None:
        assert self.folder is not None
        runs = [item for item in self.generated() if item["report"] == report_id]
        for item in runs[keep:]:
            for fmt in item["formats"]:
                with contextlib.suppress(FileNotFoundError):
                    (self.folder / f"{item['file']}.{fmt}").unlink()

    def upcoming(self) -> dict[str, int]:
        now = self._clock()
        return {
            report["id"]: self.due.get(report["id"]) or next_run(report, now, self.zone) or 0
            for report in self._project().get("reports", [])
            if report["schedule"] != "none"
        }

    def plan(self, now: int) -> list[dict[str, Any]]:
        """Refresh each scheduled definition's next run; return those that are due. A changed schedule
        restarts from the wall clock; a run missed while the station was stopped is not replayed."""
        reports = {
            report["id"]: report
            for report in self._project().get("reports", [])
            if report["schedule"] != "none"
        }
        for report_id in list(self.due):
            if report_id not in reports:
                del self.due[report_id]
                del self._plans[report_id]
        ready = []
        for report_id, report in reports.items():
            signature = wire.dumps([report["schedule"], report["at"], report["period"]])
            if self._plans.get(report_id) != signature:
                self._plans[report_id] = signature
                self.due[report_id] = next_run(report, now, self.zone) or 0
            elif self.due[report_id] <= now:
                ready.append({**report, "runAt": self.due[report_id]})
                self.due[report_id] = (
                    next_run(report, max(now, self.due[report_id]), self.zone) or 0
                )
        return ready

    async def run_due(self) -> None:
        for report in self.plan(self._clock()):
            start, end = scheduled_range(report, report.pop("runAt"))
            try:
                result = await self.build(report, start, end)
                await asyncio.to_thread(self.store, report, result)
            except Exception:
                log.exception("Scheduled report %s failed", report["id"])

    async def _loop(self) -> None:
        while True:
            await self.run_due()
            wait = min(self.due.values(), default=self._clock() + 30_000) - self._clock()
            await asyncio.sleep(min(30, max(0.5, wait / 1000)))

    def start(self) -> None:
        if self.folder is not None:
            self._task = asyncio.get_running_loop().create_task(self._loop())

    async def stop(self) -> None:
        if self._task:
            self._task.cancel()
            with contextlib.suppress(BaseException):
                await self._task

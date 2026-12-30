"""Fetch, resample and write one project's signals."""

import logging
import sqlite3
import threading
import time
from collections.abc import Callable
from typing import Any

from station.client.logger.constants import _PENDING_LIMIT, FETCH_SECONDS
from station.client.logger.errors import LinkError
from station.client.logger.link import ServerLink
from station.client.logger.outbox import Outbox
from station.client.logger.resample import Resampler
from station.core.wire import InputError
from station.datalog import Row, Sink, check_directory

log = logging.getLogger("uptime_hmi")


class ProjectLogger:
    """Fetch, resample and write one project's signals. Network and disk problems never end the loop."""

    def __init__(
        self,
        project: str,
        config: dict[str, Any],
        link: Callable[[], ServerLink],
        outbox: Outbox | None,
        key: str,
    ) -> None:
        self.project, self.config, self.key = project, config, key
        self._link_factory = link
        self._link: ServerLink | None = None
        self._outbox = outbox
        self._resampler = Resampler(config["tags"], config["rate"])
        self._sink: Sink | None = None
        self._unwritten: list[Row] = []
        self._since, self._epoch = 0, ""
        self._stop = threading.Event()
        self._thread: threading.Thread | None = None
        self.status: dict[str, Any] = {
            "state": "starting",
            "error": None,
            "rows": 0,
            "blank": 0,
            "lastRow": None,
            "file": None,
            "sources": None,
        }

    def start(self) -> None:
        self._thread = threading.Thread(
            target=self._run, name=f"datalog-{self.project}", daemon=True
        )
        self._thread.start()

    def stop(self) -> None:
        self._stop.set()
        if self._thread:
            self._thread.join(10)
        self._write()
        if self._sink:
            self._sink.close()
        if self._link:
            self._link.close()

    def _run(self) -> None:
        while not self._stop.is_set():
            started = time.monotonic()
            self.step()
            self._stop.wait(max(0.05, FETCH_SECONDS - (time.monotonic() - started)))

    def step(self) -> None:
        try:
            self._link = self._link or self._link_factory()
            data = self._link.samples(self._since, self.config["rate"], self._epoch)
        except LinkError as error:
            self.status.update(state="denied" if error.denied else "waiting", error=str(error))
            return
        if data["epoch"] != self._epoch:
            self._epoch, self._since = data["epoch"], data["seq"]
        elif data["updates"]:
            self._since = data["updates"][-1]["seq"]
        rows = self._resampler.feed(data["updates"], data["now"])
        self.status.update(sources=data["sources"], blank=self._resampler.blank)
        if rows and self._outbox and self.config["sync"]:
            try:
                self._outbox.add(self.key, self.config, rows)
            except sqlite3.Error:
                log.exception("Cannot queue logged rows for the server")
        self._unwritten.extend(rows)
        del self._unwritten[:-_PENDING_LIMIT]
        if self._write():
            self.status.update(state="logging", error=None)

    def _write(self) -> bool:
        if not self._unwritten:
            return self.status["state"] != "error"
        config = self.config
        try:
            if self._sink is None:
                check_directory(config["directory"])
                self._sink = Sink(
                    config["directory"], self.project, config["formats"], config["rotation"]
                )
            self._sink.write(config["tags"], self._unwritten)
        except (OSError, InputError) as error:
            if self._sink:
                self._sink.close()
                self._sink = None
            message = (
                str(error)
                if isinstance(error, InputError)
                else f"Cannot write to {config['directory']}: {error.strerror or error}"
            )
            self.status.update(state="error", error=message)
            return False
        self.status.update(
            rows=self.status["rows"] + len(self._unwritten),
            lastRow=self._unwritten[-1][0],
            file=str(self._sink.csv.path) if self._sink.csv and self._sink.csv.path else None,
        )
        self._unwritten = []
        return True

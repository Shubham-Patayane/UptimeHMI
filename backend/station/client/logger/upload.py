"""Send queued rows to the server in order, retrying with backoff."""

import sqlite3
import threading
import time
from collections.abc import Callable
from typing import Any

from station.client.logger.constants import PLAN_SECONDS
from station.client.logger.errors import LinkError
from station.client.logger.link import ServerLink
from station.client.logger.outbox import Outbox
from station.core import wire


class Uploader:
    """Send queued rows to the server in order, retrying with backoff. Only runs while sync is on.

    The server's plan says whether to send continuously or every few minutes; a newer sync request
    from the server sends everything queued at once."""

    def __init__(self, key: str, outbox: Outbox, link: Callable[[], ServerLink]) -> None:
        self.key = key
        self._outbox, self._link_factory = outbox, link
        self._link: ServerLink | None = None
        self._stop = threading.Event()
        self._thread: threading.Thread | None = None
        self._delay = 1.0
        self._plan_at = 0.0
        self._due = 0.0
        self._request = 0
        self.status: dict[str, Any] = {
            "state": "starting",
            "error": None,
            "pending": 0,
            "every": 0,
            "next": None,
        }

    def start(self) -> None:
        self._thread = threading.Thread(
            target=self._run, name=f"datalog-sync-{self.key}", daemon=True
        )
        self._thread.start()

    def stop(self) -> None:
        self._stop.set()
        if self._thread:
            self._thread.join(10)
        if self._link:
            self._link.close()

    def _run(self) -> None:
        while not self._stop.is_set():
            self._stop.wait(self.step())

    def _follow_plan(self, link: ServerLink, now: float) -> None:
        if now < self._plan_at:
            return
        plan = link.plan(self._outbox.pending(self.key))
        self._plan_at = now + PLAN_SECONDS
        if plan["every"] != self.status["every"] or plan["request"] > self._request:
            self._due = now
        self._request = max(self._request, plan["request"])
        self.status["every"] = plan["every"]

    def _wait(self, now: float) -> float:
        """Scheduled sync: report when the next send is due and sleep until then or the next plan check."""
        self.status["next"] = wire.now() + int((self._due - now) * 1000)
        return min(PLAN_SECONDS, max(0.1, self._due - now))

    def step(self) -> float:
        """Send one batch when due; return how long to wait before the next step."""
        try:
            now = time.monotonic()
            self._link = self._link or self._link_factory()
            self._follow_plan(self._link, now)
            every = self.status["every"]
            if every and now < self._due:
                self.status.update(
                    state="scheduled", error=None, pending=self._outbox.pending(self.key)
                )
                return self._wait(now)
            chunks = self._outbox.take(self.key)
            self.status["pending"] = len(chunks)
            if not chunks:
                self.status.update(state="synced", error=None, next=None)
                if every:
                    self._due = now + every * 60
                    return self._wait(now)
                return 1.0
            acknowledged = self._link.upload(chunks)
            self._outbox.confirm(self.key, acknowledged)
            self.status.update(state="syncing", error=None, pending=self._outbox.pending(self.key))
            self._delay = 1.0
            return 0.1
        except (LinkError, sqlite3.Error) as error:
            self.status.update(state="retrying", error=str(error))
            wait, self._delay = self._delay, min(30.0, self._delay * 2)
            return wait

"""The usage ping: the server tells the UptimeHMI project its version and how long it ran, when it
starts and every two hours.

It is on until an admin turns it off, and this is all it sends:

    {"id": <random>, "version": "0.1.0", "days": [{"day": "2026-12-31", "minutes": 1440}]}

The minutes of each day are kept in `usage-ping.json` until they are sent, so a server without
internet reports them later. Turning the ping off deletes the ID and everything that was not sent.
"""

import asyncio
import contextlib
import logging
import secrets
import time
from collections.abc import Awaitable, Callable
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import httpx
from fastapi import FastAPI, Request
from fastapi.responses import Response

from station.core import wire
from station.server.replies import Json, Reply, json_body
from station.server.sessions import Sessions
from station.storage.files import load_json, save_json
from station.version import VERSION

log = logging.getLogger("uptime_hmi")

PING_URL = "https://ping.uptimehmi.com/v1"
TICK_SECONDS = 60
# A longer step means that the PC slept: that time does not count.
LONGEST_STEP = 180
EVERY_MS = 2 * 60 * 60_000
RETRY_MS = 60 * 60_000
SAVE_MS = 10 * 60_000
KEPT_DAYS = 90

type Send = Callable[[str, dict[str, Any]], Awaitable[None]]


async def post(url: str, payload: dict[str, Any]) -> None:
    async with httpx.AsyncClient(timeout=10) as client:
        reply = await client.post(
            url, json=payload, headers={"User-Agent": f"UptimeHMI/{payload['version']}"}
        )
        reply.raise_for_status()


def _held_days(held: Any) -> dict[str, int]:
    if not isinstance(held, dict):
        return {}
    return {
        day: seconds
        for day, seconds in held.items()
        if isinstance(day, str) and wire.is_safe_integer(seconds) and seconds >= 0
    }


class UsagePing:
    """Without a `url` nothing is counted, sent or stored."""

    def __init__(
        self,
        file: Path,
        url: str | None,
        *,
        send: Send = post,
        clock: Callable[[], int] = wire.now,
    ) -> None:
        self._file, self._url, self._send, self._clock = file, url, send, clock
        held = load_json(file)
        self._wanted = held.get("enabled") is not False
        self._id = held.get("id") if isinstance(held.get("id"), str) else ""
        if self.enabled and not self._id:
            self._id = secrets.token_hex(16)
        self._sent_at = held["sentAt"] if wire.is_safe_integer(held.get("sentAt")) else None
        self._days = _held_days(held.get("days"))
        self._retry_at = 0
        self._saved_at = 0
        self._task: asyncio.Task[None] | None = None

    @property
    def enabled(self) -> bool:
        return self._wanted and self._url is not None

    def _today(self) -> str:
        return datetime.fromtimestamp(self._clock() / 1000, UTC).date().isoformat()

    def _save(self) -> None:
        held = {"enabled": self._wanted}
        if self._wanted:
            held |= {"id": self._id, "sentAt": self._sent_at, "days": self._days}
        save_json(self._file, held)
        self._saved_at = self._clock()

    def _try_to_save(self) -> None:
        """A virus scanner can hold the file for a moment. The next step saves everything again."""
        try:
            self._save()
        except OSError as error:
            log.debug("Usage ping not saved: %s", error)

    def payload(self) -> dict[str, Any]:
        """Exactly what the next ping sends."""
        days = [{"day": day, "minutes": s // 60} for day, s in sorted(self._days.items())]
        return {"id": self._id, "version": VERSION, "days": days}

    def shown(self) -> dict[str, Any]:
        return {
            "enabled": self.enabled,
            "available": self._url is not None,
            "sentAt": self._sent_at if self.enabled else None,
            "next": self.payload() if self.enabled else None,
        }

    def turn(self, on: bool) -> None:
        if on and self._wanted:
            return
        self._wanted = on
        self._id, self._sent_at, self._days = (secrets.token_hex(16) if on else ""), None, {}
        self._save()

    def count(self, seconds: float) -> None:
        """Add running time to today."""
        if not self.enabled:
            return
        today = self._today()
        self._days[today] = self._days.get(today, 0) + round(seconds)
        for day in sorted(self._days)[:-KEPT_DAYS]:
            del self._days[day]
        if abs(self._clock() - self._saved_at) >= SAVE_MS:
            self._try_to_save()

    def _due(self) -> bool:
        now = self._clock()
        if not self.enabled or not self._days or 0 < self._retry_at - now <= RETRY_MS:
            return False
        # The absolute value, as the clock of a PC can be set back.
        return self._sent_at is None or abs(now - self._sent_at) >= EVERY_MS

    async def send_if_due(self) -> bool:
        if not self._due() or self._url is None:
            return False
        payload = self.payload()
        today = self._today()
        try:
            await self._send(self._url, payload)
        except (httpx.HTTPError, OSError) as error:
            # Normal on a plant network without internet.
            log.debug("Usage ping not sent: %s", error)
            self._retry_at = self._clock() + RETRY_MS
            return False
        if payload["id"] == self._id:  # Not turned off meanwhile.
            self._sent_at = self._clock()
            # Today goes on, so it stays and is sent again with its final minutes.
            for entry in payload["days"]:
                if entry["day"] != today:
                    self._days.pop(entry["day"], None)
            self._try_to_save()
        return True

    def start(self) -> None:
        if self._url is not None:
            self._task = asyncio.get_running_loop().create_task(self._run())

    async def _run(self) -> None:
        last = time.monotonic()
        while True:
            now = time.monotonic()
            step, last = now - last, now
            try:
                if step <= LONGEST_STEP:
                    self.count(step)
                await self.send_if_due()
            except Exception:
                log.exception("Usage ping failed")
            await asyncio.sleep(TICK_SECONDS)

    async def stop(self) -> None:
        if self._task:
            self._task.cancel()
            with contextlib.suppress(asyncio.CancelledError):
                await self._task
            self._task = None
            if self.enabled:
                self._try_to_save()


def install_usage_ping(app: FastAPI, ping: UsagePing, sessions: Sessions) -> None:
    app.state.usage_ping = ping

    @app.get("/api/usage-ping")
    async def show(request: Request) -> Response:
        sessions.administrator(request)
        return Json(ping.shown())

    @app.post("/api/usage-ping")
    async def change(request: Request) -> Response:
        identity = sessions.administrator(request)
        enabled = wire.field(await json_body(request), "enabled")
        if not isinstance(enabled, bool):
            raise Reply(400, "Choose on or off")
        if not identity.valid():
            raise Reply(401, "Session expired")
        try:
            ping.turn(enabled)
        except OSError as error:
            raise Reply(507, f"Cannot store this setting: {error}") from None
        return Json(ping.shown())

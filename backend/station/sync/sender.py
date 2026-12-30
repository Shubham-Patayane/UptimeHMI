import asyncio
import contextlib
from typing import Any

import httpx

from station.core import wire
from station.storage.journal import Journal
from station.sync.config import Destination
from station.sync.samples import BATCH_SIZE


class SyncSender:
    """A single flight owns the queue head. Network errors never reach the station tick."""

    def __init__(self, journal: Journal, destination: Destination | None) -> None:
        self._journal = journal
        self._destination = destination
        self._task: asyncio.Task[None] | None = None
        self._delay = 1000
        self._retry_at: int | None = None
        self._state = "connecting" if destination else "paused" if journal.sync_id else "disabled"

    def start(self) -> None:
        if self._destination:
            self._task = asyncio.get_running_loop().create_task(
                self._keep_sending(self._destination)
            )

    def status(self) -> dict[str, Any]:
        return {"state": self._state, "retryAt": self._retry_at, **self._journal.sync_status()}

    async def _deliver(
        self, http: httpx.AsyncClient, to: Destination, samples: list[dict[str, Any]]
    ) -> None:
        response = await http.post(
            f"{to.origin}/api/stations/{to.station_id}/samples",
            content=wire.dumps(samples),
            headers={"authorization": f"Bearer {to.token}", "content-type": "application/json"},
        )
        # Entire batches commit together. Accept only a receipt for this exact tail.
        if (
            response.status_code != 204
            or response.headers.get("x-uptimehmi-ack") != samples[-1]["id"]
        ):
            raise httpx.HTTPError("Missing receipt")

    async def _keep_sending(self, to: Destination) -> None:
        limits = httpx.Limits(max_keepalive_connections=0)
        async with httpx.AsyncClient(timeout=5, limits=limits, follow_redirects=False) as http:
            while True:
                wait = 1.0
                try:
                    samples = self._journal.pending_samples(BATCH_SIZE)
                    if samples:
                        await self._deliver(http, to, samples)
                        self._journal.confirm_samples(samples)
                        self._state, self._retry_at, self._delay = "online", None, 1000
                        if len(samples) == BATCH_SIZE:
                            wait = 0.1
                except Exception:
                    self._state = "retrying"
                    wait = self._delay / 1000
                    self._retry_at = wire.now() + self._delay
                    self._delay = min(30_000, self._delay * 2)
                await asyncio.sleep(wait)

    async def stop(self) -> None:
        if self._task:
            self._task.cancel()
            with contextlib.suppress(asyncio.CancelledError):
                await self._task

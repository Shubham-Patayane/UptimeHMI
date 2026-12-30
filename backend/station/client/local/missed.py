"""Gives the server the samples and alarms it missed while it was off."""

import httpx

from station.client.local.copy import ProjectCopy
from station.core import wire
from station.sequences.host_link import HostLink
from station.server.worker_link import Worker

# The server itself decides per sample whether it has one, so a little overlap is fine.
_MARGIN_MS = 3000
_PART_MS = 5 * 60_000
_KEEP_MS = 30 * 24 * 3600_000


class MissedHistory:
    """`copy.gap` survives a restart of the client app, so nothing is lost when both were off."""

    def __init__(self, copy: ProjectCopy) -> None:
        self._copy = copy

    async def step(
        self, worker: Worker, link: HostLink | None, project: str, last_sync: int | None
    ) -> None:
        """Send one part of the gap at a time, so that everything else goes on meanwhile."""
        gap = self._copy.gap
        if link is None:
            if gap is None:
                self._copy.gap = (last_sync or wire.now()) - _MARGIN_MS
            return
        if gap is None:
            return
        now = wire.now()
        start = max(gap, now - _KEEP_MS)
        end = min(start + _PART_MS, now)
        answer = await worker.http.get(
            "/internal/missed",
            params={"start": start, "end": end},
            headers=worker.headers(),
            timeout=httpx.Timeout(30),
        )
        answer.raise_for_status()
        found = answer.json()
        if found["samples"] or found["alarms"]:
            await link.missed(project, found)
        self._copy.gap = end if end < now else None

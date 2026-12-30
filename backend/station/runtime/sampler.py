"""Live values for data loggers.

While a logger asks (and for a short while after), OPC UA is read as fast as the logger's rate
and each change of source data is kept in a short buffer. Every update says, per tag, when that
tag's source last produced a reading, so a logger can tell a new reading from a repeated one.
Simulator tags change only on the station tick; OPC UA tags change with each completed read.
"""

import asyncio
import contextlib
import logging
import secrets
from collections import deque
from collections.abc import Callable
from typing import Any

from station.core import wire
from station.opc import DEFAULT_POLL_MS
from station.runtime.station import Station

log = logging.getLogger("uptime_hmi")
STEP_SECONDS = 0.05
DEMAND_MS = 10_000
FASTEST_POLL_MS = 100
_BUFFER = 1200
_RATE_WINDOW_MS = 5000


class Sampler:
    def __init__(self, station: Station, ticked: Callable[[], int], simulator_hz: float) -> None:
        self._station = station
        self._ticked = ticked
        self._simulator_hz = simulator_hz
        self.epoch = secrets.token_hex(4)
        self._updates: deque[dict[str, Any]] = deque(maxlen=_BUFFER)
        self._reads: deque[int] = deque(maxlen=200)
        self._demand: dict[int, int] = {}
        self._seq = 0
        self._last: tuple[int, tuple[int, ...]] | None = None
        self._task: asyncio.Task[None] | None = None

    def read(self, since: int, rate: int, epoch: str) -> dict[str, Any]:
        """Updates after `since`; a first call (or one from before a restart) only learns the cursor."""
        self._demand[rate] = wire.now() + DEMAND_MS
        if self._task is None or self._task.done():
            self._task = asyncio.get_running_loop().create_task(self._run())
        self._capture()
        fresh = epoch == self.epoch and since > 0
        updates = [update for update in self._updates if update["seq"] > since] if fresh else []
        # Anything captured later carries a later time than `now`.
        return {
            "epoch": self.epoch,
            "seq": self._seq,
            "now": wire.now() - 1,
            "updates": updates,
            "sources": self.sources(),
        }

    def asking(self) -> bool:
        """True while a data logger still wants 2-10 Hz readings."""
        now = wire.now()
        return any(until > now for until in self._demand.values())

    def sources(self) -> dict[str, Any]:
        status = self._station.opc.status
        recent = [at for at in self._reads if at > wire.now() - _RATE_WINDOW_MS]
        opc = (
            round(len(recent) / (_RATE_WINDOW_MS / 1000), 1)
            if status["state"] == "online"
            else None
        )
        return {"simulator": self._simulator_hz, "opc": opc, "opcState": status["state"]}

    def _capture(self) -> None:
        station = self._station
        status = station.opc.status
        reads = station.opc.reads
        read_at = tuple(at for at, _ in reads)
        key = (self._ticked(), read_at)
        if key == self._last:
            return
        # Several PLCs: the rate is that of the slowest one.
        held = self._last[1] if self._last else ()
        if read_at and (not held or min(held) != min(read_at)):
            self._reads.append(min(read_at))
        self._last = key
        readings = station.opc.values
        times = {tag: at for at, tags in reads for tag in tags}
        values = station.values
        sources = {
            tag: (
                times[tag]
                if tag in times and tag in readings and tag not in status["faults"]
                else key[0]
            )
            for tag in values
        }
        self._seq += 1
        self._updates.append(
            {
                "seq": self._seq,
                "at": wire.now(),
                "values": values,
                "sources": sources,
                "quality": station.quality,
            }
        )

    async def _run(self) -> None:
        opc = self._station.opc
        try:
            while True:
                now = wire.now()
                self._demand = {rate: until for rate, until in self._demand.items() if until > now}
                if not self._demand:
                    return
                opc.poll_ms = max(FASTEST_POLL_MS, 1000 // max(self._demand))
                try:
                    opc.tick()
                    self._capture()
                except Exception:
                    log.exception("Logger sampling failed")
                await asyncio.sleep(STEP_SECONDS)
        finally:
            opc.poll_ms = DEFAULT_POLL_MS

    async def stop(self) -> None:
        if self._task:
            self._task.cancel()
            with contextlib.suppress(BaseException):
                await self._task

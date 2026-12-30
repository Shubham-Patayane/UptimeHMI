"""All projects that run on this PC, and the screens that show them while the server is off."""

import asyncio
import contextlib
import logging
from pathlib import Path
from typing import Any

from station.client.local.site import Screens
from station.client.local.station import LocalStation, Start
from station.client.logger import LinkError
from station.sequences.host_link import HostLink
from station.sequences.hosted import Hosted
from station.server.worker_start import start_worker

log = logging.getLogger("uptime_hmi")
_STEP_SECONDS = 1.0


class LocalStations:
    """`host` is the sequence host of this PC, which knows the projects and reaches the server."""

    def __init__(self, host: Any, folder: Path, start: Start = start_worker) -> None:
        self.host = host
        self._folder = folder
        self._start = start
        self.stations: dict[str, LocalStation] = {}
        self.screens = Screens(self, folder)
        self._task: asyncio.Task[None] | None = None

    async def begin(self) -> None:
        await self.screens.open()
        self._task = asyncio.create_task(self._run())

    async def close(self) -> None:
        if self._task:
            self._task.cancel()
            await asyncio.gather(self._task, return_exceptions=True)
        await self.screens.close()
        await asyncio.gather(*(station.stop() for station in self.stations.values()))

    async def _run(self) -> None:
        while True:
            try:
                await self.step()
            except Exception:
                log.exception("Cannot keep the stations of this PC in step")
            await asyncio.sleep(_STEP_SECONDS)

    @property
    def online(self) -> bool:
        return self.host.server["state"] == "online"

    def _link(self) -> HostLink | None:
        if not self.online:
            return None
        with contextlib.suppress(LinkError):
            return self.host.ensure_link()
        return None

    async def step(self) -> None:
        hosted: dict[str, Hosted] = self.host.hosted
        for project in [key for key in self.stations if key not in hosted]:
            station = self.stations.pop(project)
            await station.stop()
            await asyncio.to_thread(station.copy.remove)
        for project, item in hosted.items():
            if project not in self.stations:
                self.stations[project] = LocalStation(
                    item,
                    self._folder / project,
                    self.host.folder / "opc-client",
                    self.host.name,
                    self._start,
                )
        self.screens.follow()
        link, last = self._link(), self.host.server["lastSync"]
        # A project that starts slowly must not hold up the others.
        await asyncio.gather(*(station.step(link, last) for station in self.stations.values()))

    async def logins_changed(self, project: str) -> None:
        if station := self.stations.get(project):
            await station.reopen_plc()

    def address(self, project: str) -> tuple[int, str] | None:
        """Where the data logger of this PC reads the project's values without the server."""
        station = self.stations.get(project)
        if station is None or not station.ready or station.worker is None:
            return None
        return station.worker.port, station.worker.secret

    def problem(self, project: str) -> str:
        """Why the project does not run on this PC as it should, or ""."""
        station = self.stations.get(project)
        return station.problem if station else ""

    def show(self, project: str) -> str | None:
        """The address of this PC's own screens of a project, None while they are not ready."""
        station = self.stations.get(project)
        return self.screens.origin if station and station.ready else None

"""One project's station on this PC: started, kept up to date, and in step with the sequence host."""

import contextlib
import logging
import time
from collections.abc import Awaitable, Callable
from pathlib import Path
from typing import Any

import httpx

from station.client.local.copy import ProjectCopy, body_of
from station.client.local.missed import MissedHistory
from station.client.logger import LinkError
from station.opc.mapping import source_endpoints
from station.sequences.control import SERVER
from station.sequences.host_link import HostLink
from station.sequences.hosted import Hosted
from station.server.worker_link import Worker
from station.server.worker_start import start_worker

log = logging.getLogger("uptime_hmi")
_RETRY_SECONDS = 15.0
_JSON = {"content-type": "application/json"}
# The copy is published in this name; it may arm scripts, as the server already allowed that.
_SERVER_USER = {"name": "Server", "role": "admin", "local": True}

type Start = Callable[..., Awaitable[tuple[Worker, dict[str, Any]]]]


class LocalStation:
    def __init__(
        self, hosted: Hosted, folder: Path, opc_root: Path, name: str, start: Start = start_worker
    ) -> None:
        self.hosted = hosted
        self.copy = ProjectCopy(folder)
        self.worker: Worker | None = None
        self.problem = ""
        self._opc_root, self._name, self._start = opc_root, name, start
        self._missed = MissedHistory(self.copy)
        self._endpoints: list[str] = []
        self._retry_at = 0.0

    # --- one step a second -------------------------------------------------------------------

    async def step(self, link: HostLink | None, last_sync: int | None) -> None:
        """`link` reaches the server, None while it does not answer (since `last_sync`)."""
        if time.monotonic() < self._retry_at:
            return
        try:
            if link and self.hosted.cache.get("document") not in (None, self.copy.digest):
                await self._update(await link.document(self.hosted.project))
            if self.worker and self.worker.process.returncode is not None:
                log.warning("The station of %s on this PC stopped", self.hosted.project)
                await self._drop()
            if self.worker is None and self.copy.exists:
                await self._launch()
            if self.worker:
                await self._connect()
                await self._exchange(online=link is not None)
                await self._missed.step(self.worker, link, self.hosted.project, last_sync)
            self.problem = ""
        except (httpx.HTTPError, LinkError, OSError, RuntimeError, ValueError) as error:
            self.problem = str(error) or type(error).__name__
            self._retry_at = time.monotonic() + _RETRY_SECONDS
            log.warning("Station of %s on this PC: %s", self.hosted.project, self.problem)
        self.hosted.station_ready = self.ready

    @property
    def ready(self) -> bool:
        return self.worker is not None and self.worker.process.returncode is None

    async def _update(self, document: dict[str, Any]) -> None:
        if self.worker:
            answer = await self.worker.http.post(
                "/internal/publish",
                headers={**self.worker.headers(_SERVER_USER), **_JSON},
                content=body_of(document["project"]),
            )
            if answer.status_code == 400:
                raise RuntimeError(f"This PC cannot use the project: {answer.json()}")
            answer.raise_for_status()
        else:
            self.copy.create(document["project"])
        self.copy.take(document)

    async def _launch(self) -> None:
        self._endpoints = []
        self.worker, _ = await self._start(
            self.copy.database,
            self.hosted.project,
            self._opc_root,
            ",".join(self._wanted()),
            sequence_host=self._name,
            client_side=True,
        )

    def _wanted(self) -> list[str]:
        source = self.hosted.cache.get("opc")
        if not source or not self.hosted.cache.get("approved"):
            return []
        return source_endpoints(source)

    async def _connect(self) -> None:
        """The PLC session follows what the server approved."""
        wanted = self._wanted()
        if wanted == self._endpoints:
            return
        await self._tell("endpoints", wanted)
        if wanted:
            await self._tell("connect", None)
        self._endpoints = wanted

    async def _tell(self, what: str, body: Any) -> Any:
        assert self.worker is not None
        answer = await self.worker.http.post(
            f"/internal/{what}",
            headers={**self.worker.headers(), **_JSON},
            content=body_of(body),
            timeout=5,
        )
        answer.raise_for_status()
        return answer.json()

    def _lock(self) -> str:
        """Why nobody may write the PLC from this PC's screens now, or ""."""
        if self.hosted.takeover and (problem := self.hosted.control_problem):
            return problem
        if self.hosted.runner.running or self.hosted.starting:
            return "A sequence is running on this PC; manual PLC writes are blocked until it stops"
        return ""

    async def _exchange(self, online: bool) -> None:
        hosted = self.hosted
        told = hosted.from_server if online else {}
        found = await self._tell(
            "client-side",
            {
                "lock": self._lock(),
                "serverControls": bool(hosted.takeover) and hosted.lease.owner == SERVER,
                "trusted": hosted.cache.get("trusted") or [],
                "shared": told.get("shared"),
                "server": (
                    {key: told.get(key) or [] for key in ("acks", "shelves")} if told else None
                ),
                "after": self.copy.cursor,
            },
        )
        hosted.acks = found["acks"]
        for entry in found["activity"]:
            hosted.log(entry["actor"], entry["action"], entry["detail"])
        self.copy.cursor = found["cursor"]

    async def reopen_plc(self) -> None:
        """A PLC sign-in changed."""
        if self.worker:
            with contextlib.suppress(httpx.HTTPError):
                await self._tell("retry", {"reopen": True})

    # --- the end -----------------------------------------------------------------------------

    async def _drop(self) -> None:
        worker, self.worker = self.worker, None
        self.hosted.station_ready = False
        if worker:
            await worker.close()

    async def stop(self) -> None:
        worker, self.worker = self.worker, None
        self.hosted.station_ready = False
        if worker:
            await worker.stop()

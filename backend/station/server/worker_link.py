"""A running station process and the loopback client that reaches it."""

import asyncio
import contextlib
import logging
import os
import stat
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

import httpx

from station.core import wire
from station.opc.mapping import endpoint_url
from station.server.plc_list import plc_list
from station.server.worker import SECRET_HEADER, USER_HEADER
from station.sync.config import is_safe_id

log = logging.getLogger("uptime_hmi")
_STOP_SECONDS = 10


class NotRunning(Exception):
    pass


class Worker:
    """A running station process and the loopback client that reaches it."""

    def __init__(self, process: asyncio.subprocess.Process, port: int, secret: str) -> None:
        self.process = process
        self.port = port
        self.secret = secret
        self.http = httpx.AsyncClient(
            base_url=f"http://127.0.0.1:{port}",
            timeout=30,
            limits=httpx.Limits(max_connections=None, max_keepalive_connections=16),
        )

    def headers(self, user: dict[str, Any] | None = None) -> dict[str, str]:
        headers = {SECRET_HEADER: self.secret}
        if user is not None:
            headers[USER_HEADER] = wire.dumps(user)
        return headers

    async def status(self) -> dict[str, Any]:
        response = await self.http.get("/internal/status", headers=self.headers(), timeout=5)
        response.raise_for_status()
        return response.json()

    def kill(self) -> None:
        with contextlib.suppress(ProcessLookupError):
            self.process.kill()

    async def stop(self) -> None:
        try:
            with contextlib.suppress(httpx.HTTPError):
                await self.http.post("/internal/stop", headers=self.headers(), timeout=5)
            try:
                await asyncio.wait_for(self.process.wait(), _STOP_SECONDS)
            except TimeoutError:
                log.warning("Worker did not stop in time; ending it")
                self.kill()
                await self.process.wait()
        finally:
            await self.close()

    async def close(self) -> None:
        if self.process.stdin:
            self.process.stdin.close()
        await self.http.aclose()


@dataclass
class Entry:
    id: str
    saved: dict[str, Any] | None = None
    worker: Worker | None = None
    live: dict[str, Any] | None = None
    starting: bool = False
    stopping: asyncio.Task[None] | None = None
    watch: asyncio.Task[None] | None = None
    error: str | None = None
    # Whether the running station was last seen holding (or trying to hold) its PLC connection.
    linked: bool = False
    crashes: list[int] = field(default_factory=list)
    streams: set[asyncio.Event] = field(default_factory=set)

    def status(self) -> dict[str, Any]:
        live = self.live if self.worker else None
        project = live["project"] if live else self.saved
        state = (
            "stopping"
            if self.stopping
            else (
                "starting"
                if self.starting
                else "error" if self.error else "running" if self.worker else "stopped"
            )
        )
        result: dict[str, Any] = {
            "id": self.id,
            "name": project["name"] if project else self.id,
            "pages": len(project["layout"]["pages"]) if project else 0,
            "tags": len(project["opc"]["tags"]) if project else 0,
            "state": state,
            "panels": live["panels"] if live else 0,
            "sequence": bool(live and live["sequence"]),
            "plcs": live["plcs"] if live else plc_list(project) if project else [],
        }
        if live:
            result["opc"] = live["opc"]
            result["alarms"] = live["alarms"]
        if self.error:
            result["error"] = self.error
        return result


def project_endpoints(raw: str | None) -> dict[str, str]:
    entries = wire.loads(raw or "{}")
    if not isinstance(entries, dict):
        raise ValueError("Expected a project endpoint map")
    for project_id, endpoint in entries.items():
        if not is_safe_id(project_id):
            raise ValueError("Invalid project ID in endpoint map")
        endpoint_url(endpoint)
    return entries


def _real_directory(path: Path) -> bool:
    return stat.S_ISDIR(os.lstat(path).st_mode)


def _worker_environment(secret: str) -> dict[str, str]:
    """Workers get no server settings such as account passwords, only their secret."""
    env = {key: value for key, value in os.environ.items() if not key.startswith("UPTIME_HMI_")}
    env["UPTIME_HMI_WORKER_SECRET"] = secret
    if dsn := os.environ.get("UPTIME_HMI_TIMESCALE_DSN"):
        env["UPTIME_HMI_TIMESCALE_DSN"] = dsn
    for key in (
        "UPTIME_HMI_INFLUX_URL",
        "UPTIME_HMI_INFLUX_TOKEN",
        "UPTIME_HMI_INFLUX_ORG",
        "UPTIME_HMI_INFLUX_BUCKET",
        "UPTIME_HMI_RETENTION_DAYS",
    ):
        if value := os.environ.get(key):
            env[key] = value
    return env

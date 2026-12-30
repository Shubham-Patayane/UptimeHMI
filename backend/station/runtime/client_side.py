"""A station that runs on the client PC of a project, next to the one on the server.

It holds a copy of the project and reads the same PLC, so alarms, calculated tags, scripts and the
screens go on without the server. The client app starts it, and once a second tells it what it needs
to know: whether the server is in control, and what the operators did on the server meanwhile."""

import time
from collections.abc import Callable
from typing import TYPE_CHECKING, Any

from fastapi import FastAPI, Request
from fastapi.responses import Response

from station.server.replies import Json, json_body

if TYPE_CHECKING:
    from station.runtime.loop import Runtime
    from station.runtime.station import Station

FRESH_SECONDS = 5.0
_SILENT = "The client app has not confirmed that this PC may write the PLC."


class ClientSide:
    """What the client app last said about writing the PLC from this PC."""

    def __init__(self) -> None:
        self._lock = _SILENT
        self._server_controls = False
        self._until = float("-inf")

    def update(self, lock: str, server_controls: bool) -> None:
        self._lock, self._server_controls = lock, server_controls
        self._until = time.monotonic() + FRESH_SECONDS

    @property
    def _fresh(self) -> bool:
        return time.monotonic() < self._until

    @property
    def lock(self) -> str:
        """Why the PLC may not be written from here now, "" when it may."""
        return self._lock if self._fresh else _SILENT

    @property
    def scripts_wait(self) -> bool:
        """The server runs the scripts while it is in control."""
        return self._server_controls or not self._fresh


def _exchange(station: Station, side: ClientSide, body: dict[str, Any]) -> dict[str, Any]:
    side.update(body["lock"], body["serverControls"])
    station.opc.vouch(body["trusted"])
    if body["shared"] is not None:
        station.shared.receive(body["shared"])
    # Without the server there is nothing to take over; what operators do here stays.
    if (online := body["server"]) is not None:
        station.journal.mirror_alarms(station.project["alarms"], online["acks"], online["shelves"])
    entries, cursor = station.journal.activity_after(body["after"])
    return {
        "opc": station.opc.status["state"],
        "acks": station.journal.recent_acks(),
        "activity": entries,
        "cursor": cursor,
    }


def install_client_side(app: FastAPI, runtime: Runtime, trusted: Callable[[Request], None]) -> None:
    """Register what only the client app asks of its station."""
    side = runtime.station.client_side = ClientSide()

    @app.post("/internal/client-side")
    async def exchange(request: Request) -> Response:
        trusted(request)
        return Json(_exchange(runtime.station, side, await json_body(request, 1024 * 1024)))

    @app.get("/internal/missed")
    async def missed(start: int, end: int, request: Request) -> Response:
        """What happened in a period the server was away: samples and alarms."""
        trusted(request)
        journal = runtime.station.journal
        simulated = set(runtime.station.skid.values)
        # The simulator runs on each side by itself, so its values say nothing to the server.
        samples = [
            {**row, "values": {tag: v for tag, v in row["values"].items() if tag not in simulated}}
            for row in journal.history(start, 600, end)
        ]
        return Json({"samples": samples, "alarms": journal.alarms_between(start, end)})


def install_missed(app: FastAPI, runtime: Runtime, trusted: Callable[[Request], None]) -> None:
    """Register how a station on the server takes in what it missed."""

    @app.post("/internal/missed")
    async def fill(request: Request) -> Response:
        trusted(request)
        body = await json_body(request, MISSED_LIMIT)
        runtime.station.journal.fill(body["samples"], body["alarms"])
        return Json(None)

    @app.post("/internal/acks")
    async def acks(request: Request) -> Response:
        """Alarms operators acknowledged on the client PC while the server was away."""
        trusted(request)
        station = runtime.station
        station.journal.mirror_alarms(station.project["alarms"], await json_body(request), None)
        return Json(None)


MISSED_LIMIT = 8 * 1024 * 1024
__all__ = ["MISSED_LIMIT", "ClientSide", "install_client_side", "install_missed"]

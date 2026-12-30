"""This PC's own screens: the same pages as on the server, answered by the stations on this PC.

Reachable from this PC only. The panel window moves here when the server stops answering."""

import asyncio
import contextlib
import socket
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path
from typing import TYPE_CHECKING, Any

from fastapi import FastAPI, Request, WebSocket
from fastapi.responses import Response

from station.client.local.people import People
from station.core import wire
from station.core.wire import InputError
from station.runtime.app import secure_app
from station.server.forward import bridge, forward
from station.server.replies import Json, Reply, json_body, redirect
from station.server.sessions import Identity
from station.server.web import Service, asset_route, client_file
from station.server.worker_link import Entry, NotRunning, Worker
from station.storage.files import load_json, save_json
from station.sync.config import is_safe_id

if TYPE_CHECKING:
    from station.client.local.stations import LocalStations


class Screens:
    def __init__(self, stations: LocalStations, folder: Path) -> None:
        self._stations = stations
        self._file = folder / "screens.json"
        self.people = People()
        self.port = 0
        self._service: Service | None = None
        self._serving: asyncio.Task[None] | None = None
        # The open streams per project, as the forwarding keeps them.
        self.entries: dict[str, Entry] = {}

    @property
    def origin(self) -> str:
        return f"http://127.0.0.1:{self.port}" if self.port else ""

    async def open(self) -> None:
        """On the same port as last time where possible, so a kept address still works."""
        listener = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        kept = load_json(self._file).get("port")
        try:
            listener.bind(("127.0.0.1", kept if isinstance(kept, int) else 0))
        except OSError, OverflowError:
            listener.close()
            listener = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
            listener.bind(("127.0.0.1", 0))
        self.port = listener.getsockname()[1]
        if self.port != kept:
            self._file.parent.mkdir(parents=True, exist_ok=True)
            save_json(self._file, {"port": self.port})
        self._service = Service(create_screens_app(self))
        self._serving = asyncio.create_task(self._service.serve(sockets=[listener]))

    async def close(self) -> None:
        if self._service and self._serving:
            for entry in self.entries.values():
                for closing in entry.streams:
                    closing.set()
            self._service.should_exit = True
            with contextlib.suppress(Exception):
                await asyncio.wait_for(self._serving, 8)

    def follow(self) -> None:
        copies = {
            project: station.copy.users
            for project, station in self._stations.stations.items()
            if station.copy.exists
        }
        self.people.follow(copies)

    def worker(self, project: str) -> tuple[Entry, Worker]:
        station = self._stations.stations.get(project)
        if station is None:
            raise Reply(404, "This project does not run on this PC")
        if station.worker is None:
            raise NotRunning
        return self.entries.setdefault(project, Entry(project)), station.worker

    @property
    def host(self) -> Any:
        return self._stations.host

    @property
    def server_online(self) -> bool:
        return self._stations.online


def create_screens_app(screens: Screens) -> FastAPI:
    people, host = screens.people, screens.host

    @asynccontextmanager
    async def lifetime(_: FastAPI) -> AsyncIterator[None]:
        yield

    app = secure_app(lifetime, False)

    def member(identity: Identity, project: str) -> Identity:
        if project not in (identity.user.get("projects") or []):
            raise Reply(403, "Not assigned to this project")
        return identity

    @app.exception_handler(NotRunning)
    async def not_running(request: Request, _: NotRunning) -> Response:
        return Json("The project is starting on this PC.", 409)

    @app.get("/")
    async def home() -> Response:
        return redirect("/projects")

    @app.get("/projects")
    async def index() -> Response:
        return client_file()

    @app.get("/projects/{project_id}/")
    @app.get("/projects/{project_id}/panel")
    async def panel(project_id: str) -> Response:
        if not is_safe_id(project_id):
            raise Reply(404, "Not found")
        return client_file()

    asset_route(app)
    people.routes(app)

    @app.post("/api/go-on")
    async def go_on(request: Request) -> Response:
        """The panel window moved here from the server; its key stands for the sign-in there."""
        cookie = people.go_on(wire.field(await json_body(request), "key"))
        if cookie is None:
            raise Reply(401, "Sign in required")
        return Json(None, headers={"Set-Cookie": cookie})

    @app.get("/api/this-pc")
    async def this_pc() -> Response:
        """Whether the server is back, and where it is."""
        return Json({"server": host.origin, "online": screens.server_online})

    @app.get("/api/sequence-hosts/{project}")
    async def sequence_host(project: str, request: Request) -> Response:
        member(people.identify(request), project)
        status = host.status(project)
        return Json(
            {
                "host": host.client,
                "hostName": host.name,
                "pending": None,
                "pendingName": "",
                "version": 0,
                "online": True,
                "lastSeen": wire.now(),
                "run": status["run"],
                "runId": status["runId"],
                "opc": status["opc"]["state"],
                "stopping": False,
                "clients": [],
            }
        )

    @app.post("/api/sequence-hosts/{project}/grants")
    async def grant(project: str, request: Request) -> Response:
        user = member(people.identify(request), project).user
        if user["role"] == "viewer":
            raise Reply(403, "Operator access required to start or stop sequences")
        return Json({"token": host.grant_here(project, user)})

    @app.post("/api/sequence-hosts/{project}/stop")
    async def stop(project: str, request: Request) -> Response:
        user = member(people.identify(request), project).user
        if user["role"] == "viewer":
            raise Reply(403, "Operator access required to start or stop sequences")
        try:
            return Json(host.stop_local(project, user["name"], "on this PC"))
        except InputError as error:
            raise Reply(409, str(error)) from None

    @app.api_route("/projects/{project}/api/{path:path}", methods=["GET", "POST"])
    async def station(project: str, path: str, request: Request) -> Response:
        identity = member(people.identify(request), project)
        entry, worker = screens.worker(project)
        return await forward(entry, worker, request, path, identity)

    @app.websocket("/projects/{project}/api/live")
    async def live(connection: WebSocket, project: str) -> None:
        try:
            identity = member(people.identify_cookie(connection.headers.get("cookie", "")), project)
            _, worker = screens.worker(project)
        except Reply, NotRunning:
            await connection.close(code=4401)
            return
        await bridge(connection, worker, identity)

    return app

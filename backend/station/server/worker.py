"""One project station in its own process, reachable only through the projects supervisor.

Started as `python -m station.server.worker`. Prints `PORT <n>` once on stdout, then serves on
loopback. Every request must carry the per-worker secret; the supervisor has already
authenticated the user and passes the identity along. The worker exits when stdin closes,
so a supervisor that dies never leaves a station holding its database.
"""

import argparse
import asyncio
import hmac
import logging
import os
import socket
import sys
import threading
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Any

from fastapi import FastAPI, Request
from fastapi.responses import Response

from station.core import wire
from station.core.wire import SAVE_LIMIT
from station.opc import OpcLink, approved_endpoints
from station.opc.mapping import source_endpoints
from station.runtime.app import Context, Runtime, station_router
from station.runtime.client_side import install_client_side, install_missed
from station.runtime.shared_values import shared_offer
from station.runtime.station import HOST_RUNS
from station.server.guard import install_errors
from station.server.plc_list import plc_list
from station.server.replies import Json, Reply, json_body
from station.server.sessions import Identity
from station.server.web import Service

SECRET_HEADER = "x-uptimehmi-worker"
USER_HEADER = "x-uptimehmi-user"
FAULT_EXIT = 3

log = logging.getLogger("uptime_hmi")


def create_worker_app(
    runtime: Runtime, secret: str, service: list[Service], client_side: bool = False
) -> FastAPI:
    @asynccontextmanager
    async def lifetime(_: FastAPI) -> AsyncIterator[None]:
        runtime.start()
        try:
            yield
        finally:
            await runtime.close()

    app = FastAPI(
        lifespan=lifetime, openapi_url=None, docs_url=None, redoc_url=None, redirect_slashes=False
    )
    install_errors(app, "Station error")

    def trusted(request: Request) -> None:
        if not hmac.compare_digest(
            request.headers.get(SECRET_HEADER, "").encode(), secret.encode()
        ):
            raise Reply(403, "Forbidden")

    def resolve(request: Request) -> Context:
        trusted(request)
        user = wire.loads(request.headers.get(USER_HEADER, "null"))
        if not isinstance(user, dict):
            raise Reply(401, "Sign in required")
        return Context(runtime, Identity(user, lambda: True))

    def resolve_socket(socket: Any) -> Context:
        if not hmac.compare_digest(socket.headers.get(SECRET_HEADER, "").encode(), secret.encode()):
            raise Reply(403, "Forbidden")
        user = wire.loads(socket.headers.get(USER_HEADER, "null"))
        if not isinstance(user, dict):
            raise Reply(401, "Sign in required")
        return Context(runtime, Identity(user, lambda: True))

    app.state.resolve_socket = resolve_socket

    @app.get("/internal/status")
    async def status(request: Request) -> Response:
        trusted(request)
        station = runtime.station
        return Json(
            {
                "project": station.project,
                "revision": station.config["revision"],
                "acks": station.journal.recent_acks(),
                "shelves": station.journal.shelves(),
                "alarms": station.journal.active_alarms(),
                "panels": len(runtime.panels),
                "sequence": station.runner.state["status"] == "running",
                "opc": station.opc.status["state"],
                "plcs": plc_list(station.project, station.opc.status, station.modbus.status),
                "sequenceHost": station.sequence_host,
                "takeover": station.takeover.status(),
            }
        )

    @app.post("/internal/sequence-host")
    async def sequence_host(request: Request) -> Response:
        """Set which client PC hosts the sequences ("" for this station) and that PC's last reported run
        state, valid for `ttl` ms. Setting and the running check happen in one step, so no start can slip
        in between; the caller reverts when `running`."""
        trusted(request)
        body = await json_body(request)
        host, run, ttl = (
            wire.field(body, "host"),
            wire.field(body, "run") or "unknown",
            wire.field(body, "ttl") or 0,
        )
        if (
            not isinstance(host, str)
            or run not in HOST_RUNS
            or not wire.is_safe_integer(ttl)
            or ttl < 0
        ):
            raise Reply(400, "Invalid host")
        station = runtime.station
        station.sequence_host = host
        station.set_host_run(run, int(ttl))
        client = wire.field(body, "client")
        if isinstance(client, dict):
            station.takeover.client_report(client, int(ttl))
        runtime.broadcast()
        return Json({"running": station.runner.running})

    @app.get("/internal/shared")
    async def shared_offers(request: Request) -> Response:
        """The tags this project shares, as they are now."""
        trusted(request)
        return Json(shared_offer(runtime.station))

    @app.post("/internal/shared")
    async def shared_delivery(request: Request) -> Response:
        """Values of the tags this project takes from others."""
        trusted(request)
        delivery = await json_body(request)
        if not isinstance(delivery, dict):
            raise Reply(400, "Invalid delivery")
        runtime.station.shared.receive(delivery)
        return Json(None)

    @app.post("/internal/connect")
    async def connect(request: Request) -> Response:
        """Open the PLC connection that was open before a restart. Sequences are never resumed."""
        trusted(request)
        station = runtime.station
        source = station.project["opc"]
        station.opc_driver.connect(source)
        station.journal.log(
            "Server", "Reconnected OPC UA after a restart", " · ".join(source_endpoints(source))
        )
        runtime.broadcast()
        return Json(None)

    @app.post("/internal/endpoints")
    async def endpoints(request: Request) -> Response:
        """The approved PLC addresses after an administrator changed them. An open session stays."""
        trusted(request)
        found = await json_body(request)
        runtime.station.opc.endpoints = approved_endpoints(",".join(found))
        return Json(None)

    @app.post("/internal/publish")
    async def publish(request: Request) -> Response:
        """The project from its folder, published in the name of the user who asked for it."""
        user = resolve(request).user
        project = await json_body(request, SAVE_LIMIT)
        station = runtime.station
        try:
            station.command(
                user, {"kind": "save", "revision": station.config["revision"], "project": project}
            )
        except wire.InputError as error:
            raise Reply(400, str(error)) from None
        runtime.broadcast()
        return Json(None)

    @app.post("/internal/retry")
    async def retry(request: Request) -> Response:
        """A certificate or a PLC sign-in changed; `reopen` replaces a session that works, too."""
        trusted(request)
        runtime.station.opc.retry(wire.field(await json_body(request), "reopen") is True)
        return Json(None)

    @app.post("/internal/stop")
    async def stop(request: Request) -> Response:
        trusted(request)
        runtime.end_streams()
        service[0].should_exit = True
        return Json(None)

    if client_side:
        install_client_side(app, runtime, trusted)
    else:
        install_missed(app, runtime, trusted)
    app.include_router(station_router(resolve))
    return app


def main() -> None:
    parser = argparse.ArgumentParser(prog="uptimehmi-worker")
    parser.add_argument("--database", required=True)
    parser.add_argument("--station-id", required=True)
    parser.add_argument("--opc-root", required=True)
    parser.add_argument("--endpoints", default="")
    parser.add_argument("--sequence-host", default="")
    parser.add_argument("--client-side", action="store_true")
    args = parser.parse_args()
    secret = os.environ.pop("UPTIME_HMI_WORKER_SECRET", "")
    if len(secret) < 32:
        sys.exit("UptimeHMI worker: missing secret")
    logging.basicConfig(
        level=logging.INFO, format=f"%(asctime)s %(levelname)s [{args.station_id}] %(message)s"
    )

    holder: list[Service] = []
    exit_code = [0]

    def fault(error: BaseException) -> None:
        log.error("Runtime fault", exc_info=error)
        exit_code[0] = FAULT_EXIT
        holder[0].should_exit = True

    opc = OpcLink(approved_endpoints(args.endpoints), args.opc_root)
    runtime = Runtime(
        args.database,
        station_id=args.station_id,
        opc=opc,
        on_fault=fault,
        # The server writes the scheduled report files, once.
        scheduled_reports=not args.client_side,
    )
    runtime.station.sequence_host = args.sequence_host
    service = Service(create_worker_app(runtime, secret, holder, args.client_side))
    holder.append(service)

    listener = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    listener.bind(("127.0.0.1", 0))
    print(f"PORT {listener.getsockname()[1]}", flush=True)

    def orphaned() -> None:
        sys.stdin.read()
        service.stop()

    threading.Thread(target=orphaned, daemon=True).start()
    asyncio.run(service.serve(sockets=[listener]))
    sys.exit(exit_code[0])


if __name__ == "__main__":
    main()

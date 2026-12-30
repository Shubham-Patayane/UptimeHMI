"""One running station: simulator tick, live panel stream, commands and optional hub sync."""

import asyncio
from collections.abc import AsyncIterator, Callable
from contextlib import asynccontextmanager
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from fastapi import APIRouter, Depends, FastAPI, Request, WebSocket
from fastapi.responses import Response

from simulators.plcs.tank import demo_settings
from station.alarms import notify
from station.alarms.notify import Notifier
from station.core import wire
from station.core.wire import SAVE_LIMIT
from station.opc import OpcLink
from station.opc.modbus import parse_modbus
from station.opc.modbus_link import probe
from station.reports import reports_router
from station.runtime.loop import Runtime
from station.runtime.panel import Panel, event
from station.runtime.scripts import can_arm_scripts
from station.server.config import Account
from station.server.guard import STATION_CSP, Guard, install_errors
from station.server.replies import Json, Reply, json_body
from station.server.sessions import Identity, Sessions, can_engineer
from station.server.web import asset_route, client_file
from station.sync.config import Destination
from station.widgets.custom import INSTALL_LIMIT, install_plugin, list_plugins, plugin_script
from station.widgets.frame import FRAME_CSP, frame_document

__all__ = [
    "Context",
    "Panel",
    "Runtime",
    "create_station_app",
    "event",
    "secure_app",
    "station_router",
]


@dataclass(frozen=True)
class Context:
    runtime: Runtime
    identity: Identity

    @property
    def user(self) -> dict[str, Any]:
        return self.identity.user


def _engineer(context: Context) -> None:
    if not can_engineer(context.user):
        raise Reply(403, "Engineer access required")


def _still_open(context: Context) -> None:
    if not context.identity.valid():
        raise Reply(401, "Session expired")
    if context.runtime.closed:
        raise Reply(409, "Station stopped")


def station_router(resolve: Callable[..., Context]) -> APIRouter:
    """Station API. `resolve` authenticates the caller and selects the running station."""
    router = APIRouter()

    @router.get("/api/sync")
    async def sync(context: Context = Depends(resolve)) -> Response:
        status = context.runtime.sync.status()
        historian = context.runtime.journal.historian.status()
        return Json(
            {
                **status,
                "stationId": status["stationId"] or context.runtime.station_id,
                "historian": historian,
            }
        )

    @router.get("/api/snapshot")
    async def snapshot(context: Context = Depends(resolve)) -> Response:
        """The screens and their values at this moment, for a picture of the project."""
        return Json(context.runtime.snapshot())

    @router.get("/api/opc/endpoints")
    async def endpoints(context: Context = Depends(resolve)) -> Response:
        _engineer(context)
        return Json(context.runtime.station.opc.endpoints)

    @router.get("/api/opc/browse")
    async def browse(
        node: str = "", endpoint: str = "", context: Context = Depends(resolve)
    ) -> Response:
        _engineer(context)
        try:
            page = await context.runtime.station.opc.browse(node, endpoint)
        except wire.InputError as error:
            raise Reply(400, str(error)) from None
        _still_open(context)
        return Json(page)

    @router.get("/api/opc/variables")
    async def variables(
        node: str = "", endpoint: str = "", context: Context = Depends(resolve)
    ) -> Response:
        """Every number and on/off variable below one folder of the PLC."""
        _engineer(context)
        try:
            found = await context.runtime.station.opc.find(node, endpoint)
        except wire.InputError as error:
            raise Reply(400, str(error)) from None
        _still_open(context)
        return Json(found)

    @router.post("/api/modbus/probe")
    async def modbus_probe(request: Request, context: Context = Depends(resolve)) -> Response:
        """Try a Modbus connection before it is saved."""
        _engineer(context)
        try:
            found = await probe(await json_body(request))
        except wire.InputError as error:
            raise Reply(400, str(error)) from None
        _still_open(context)
        return Json(found)

    @router.get("/api/modbus/demo")
    async def modbus_demo(context: Context = Depends(resolve)) -> Response:
        """Settings and tags of the simulated device."""
        _engineer(context)
        return Json(parse_modbus(demo_settings()))

    @router.get("/api/stream")
    async def stream(context: Context = Depends(resolve)) -> Response:
        return context.runtime.stream(context.identity.valid, context.user["name"])

    @router.websocket("/api/live")
    async def live_feed(socket: WebSocket) -> None:
        resolve_socket = getattr(socket.app.state, "resolve_socket", None)
        if resolve_socket is None:
            await socket.close(code=4401)
            return
        try:
            context = resolve_socket(socket)
        except Reply:
            await socket.close(code=4401)
            return
        await context.runtime.live(socket, context.identity.valid, context.user["name"])

    @router.post("/api/stream/scope")
    async def stream_scope(request: Request, context: Context = Depends(resolve)) -> Response:
        body = await json_body(request)
        _still_open(context)
        try:
            context.runtime.narrow(
                wire.field(body, "stream"), context.user["name"], wire.field(body, "tags")
            )
        except wire.InputError as error:
            raise Reply(400, str(error)) from None
        return Json(None)

    @router.get("/api/history")
    async def history(
        end: str = "", span: str = "", points: str = "", context: Context = Depends(resolve)
    ) -> Response:
        try:
            until = float(end) if end.strip() else wire.now()
            window = float(span) if span.strip() else 3600_000
            buckets = int(points) if points.strip() else 0
        except ValueError:
            until, window, buckets = float("nan"), float("nan"), -1
        if not wire.is_safe_integer(until) or not wire.is_safe_integer(window) or window <= 0:
            raise Reply(400, "Invalid end time")
        if buckets < 0 or buckets > 3601:
            raise Reply(400, "Invalid point count")
        until, window = int(until), int(window)
        limit = (
            3601 if window <= 3600_000 and not buckets else min(200_000, max(1, window // 1000 + 1))
        )
        points = buckets or (240 if window > 3600_000 else 0)
        return Json(context.runtime.journal.history(until - window, limit, until, points))

    @router.post("/api/command")
    async def command(request: Request, context: Context = Depends(resolve)) -> Response:
        body = await json_body(request, SAVE_LIMIT)
        _still_open(context)
        try:
            plc_write = context.runtime.station.command(context.user, body)
            if plc_write is not None:
                # A panel that disconnects mid-write must not cancel the write before its outcome is journaled.
                await asyncio.shield(plc_write)
        except wire.InputError as error:
            raise Reply(400, str(error)) from None
        context.runtime.broadcast()
        return Json(None)

    @router.get("/api/datalog/samples")
    async def datalog_samples(
        since: str = "0", rate: str = "1", epoch: str = "", context: Context = Depends(resolve)
    ) -> Response:
        if context.user["role"] == "viewer":
            raise Reply(403, "Operator access required to log data")
        if (
            not (since.isascii() and since.isdigit())
            or not wire.is_safe_integer(int(since))
            or rate not in ("1", "2", "5", "10")
        ):
            raise Reply(400, "Invalid cursor or rate")
        _still_open(context)
        return Json(context.runtime.sampler.read(int(since), int(rate), epoch))

    def admin(context: Context) -> Notifier:
        if context.user["role"] != "admin" and not context.user.get("local"):
            raise Reply(403, "Admin access required")
        return context.runtime.station.notifier

    @router.get("/api/audit/verify")
    async def verify_audit(context: Context = Depends(resolve)) -> Response:
        admin(context)
        report = await asyncio.to_thread(context.runtime.journal.verify)
        _still_open(context)
        return Json(report)

    @router.get("/api/notify")
    async def notify_settings(context: Context = Depends(resolve)) -> Response:
        return Json(notify.public(admin(context).settings()))

    @router.post("/api/notify")
    async def save_notify(request: Request, context: Context = Depends(resolve)) -> Response:
        notifier = admin(context)
        body = await json_body(request)
        _still_open(context)
        try:
            return Json(notifier.save(body, context.user["name"]))
        except wire.InputError as error:
            raise Reply(400, str(error)) from None

    @router.post("/api/notify/test")
    async def test_notify(context: Context = Depends(resolve)) -> Response:
        notifier = admin(context)
        settings, actor = notifier.settings(), context.user["name"]
        if not settings["email"]["enabled"] and not settings["webhook"]["enabled"]:
            raise Reply(400, "Enable email or webhooks and save first")
        results = await asyncio.to_thread(notifier.deliver, settings, notifier.test_fields(actor))
        _still_open(context)
        for target, error in results:
            context.runtime.journal.log(
                actor,
                "Test notification failed" if error else "Test notification sent",
                f"{target}" + (f" · {error}" if error else ""),
            )
        context.runtime.broadcast()
        return Json([{"target": target, "error": error} for target, error in results])

    @router.get("/api/custom-widgets")
    async def custom_widgets(context: Context = Depends(resolve)) -> Response:
        return Json(list_plugins(context.runtime.widgets))

    @router.post("/api/custom-widgets")
    async def install_custom_widget(
        request: Request, context: Context = Depends(resolve)
    ) -> Response:
        _engineer(context)
        body = await json_body(request, INSTALL_LIMIT)
        _still_open(context)
        try:
            listing = await asyncio.to_thread(install_plugin, context.runtime.widgets, body)
        except wire.InputError as error:
            raise Reply(400, str(error)) from None
        context.runtime.station.journal.log(context.user["name"], "Installed widget", listing["id"])
        return Json(listing)

    def script(context: Context, plugin_id: str) -> str:
        try:
            return plugin_script(context.runtime.widgets, plugin_id)
        except LookupError:
            raise Reply(404, "Unknown custom widget") from None
        except wire.InputError as error:
            raise Reply(400, str(error)) from None

    @router.get("/api/custom-widgets/{plugin_id}/widget.js")
    async def custom_widget_script(plugin_id: str, context: Context = Depends(resolve)) -> Response:
        return Response(script(context, plugin_id), media_type="text/javascript; charset=utf-8")

    # Panels frame this document; a srcdoc frame would inherit the station policy, which forbids inline scripts.
    @router.get("/api/custom-widgets/{plugin_id}/frame")
    async def custom_widget_frame(plugin_id: str, context: Context = Depends(resolve)) -> Response:
        return Response(
            frame_document(script(context, plugin_id)),
            media_type="text/html; charset=utf-8",
            headers={"Content-Security-Policy": FRAME_CSP},
        )

    @router.get("/api/scripts")
    async def scripts(context: Context = Depends(resolve)) -> Response:
        station = context.runtime.station
        return Json(station.scripts.status(station.project["scripts"]))

    @router.post("/api/scripts/{script_id}/{action}")
    async def script_action(
        script_id: str, action: str, request: Request, context: Context = Depends(resolve)
    ) -> Response:
        if not can_arm_scripts(context.user):
            raise Reply(403, "Admin access required")
        body = await json_body(request)
        _still_open(context)
        station = context.runtime.station
        try:
            if action == "run":
                station.run_script(context.user, script_id)
            elif action == "enabled":
                station.set_script_enabled(context.user, script_id, wire.field(body, "enabled"))
            else:
                raise Reply(404, "Not found")
        except wire.InputError as error:
            raise Reply(400, str(error)) from None
        context.runtime.broadcast()
        return Json(None)

    router.include_router(reports_router(resolve))
    return router


def secure_app(lifetime: Any, tls: bool) -> FastAPI:
    app = FastAPI(
        lifespan=lifetime, openapi_url=None, docs_url=None, redoc_url=None, redirect_slashes=False
    )
    app.add_middleware(Guard, tls=tls, csp=STATION_CSP, blocked="Use the station URL directly")
    install_errors(app, "Station error")
    return app


def create_station_app(
    database: str,
    *,
    accounts: dict[str, Account] | None = None,
    tls: bool = False,
    station_id: str | None = None,
    sync: Destination | None = None,
    opc: OpcLink | None = None,
    widgets: str | Path | None = None,
    reports: str | Path | None = None,
) -> FastAPI:
    runtime = Runtime(
        database, station_id=station_id, sync=sync, opc=opc, widgets=widgets, reports=reports
    )
    sessions = Sessions(
        accounts,
        tls,
        managed=False,
        on_login=lambda user: runtime.journal.log(user["name"], "Signed in", user["role"]),
        on_logout=lambda user: runtime.journal.log(user["name"], "Signed out", user["role"]),
    )

    @asynccontextmanager
    async def lifetime(_: FastAPI) -> AsyncIterator[None]:
        runtime.start()
        try:
            yield
        finally:
            await runtime.close()

    app = secure_app(lifetime, tls)
    app.state.runtime = runtime

    def resolve(request: Request) -> Context:
        return Context(runtime, sessions.identify(request))

    def resolve_socket(socket: Any) -> Context:
        return Context(runtime, sessions.identify_cookie(socket.headers.get("cookie", "")))

    app.state.resolve_socket = resolve_socket

    @app.get("/")
    @app.get("/panel")
    @app.get("/designer")
    async def index() -> Response:
        return client_file()

    asset_route(app)
    sessions.routes(app)
    app.include_router(station_router(resolve))
    return app

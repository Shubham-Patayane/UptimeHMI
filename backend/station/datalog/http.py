"""Projects-server endpoints for logging grants, live samples and synced data."""

import asyncio
import contextlib
import logging
from collections.abc import AsyncIterator
from pathlib import Path
from typing import Any

import httpx
from fastapi import FastAPI, Request
from fastapi.responses import Response

from station.core import wire
from station.core.wire import InputError, has_control
from station.datalog.config import _OPERATOR_ROLES, SYNC_EVERY, UPLOAD_LIMIT
from station.datalog.plans import Grants, SyncPlans
from station.datalog.synced import SyncedLogs, parse_upload
from station.opc.mapping import source_endpoints
from station.server.plc_access import trusted_certificates
from station.server.replies import Json, Reply, json_body
from station.server.sessions import Sessions, can_engineer
from station.sync.config import is_safe_id

log = logging.getLogger("uptime_hmi")
_LOG_STATES = ("off", "starting", "logging", "waiting", "denied", "error")


def install_datalog(app: FastAPI, manager: Any, sessions: Sessions) -> None:
    """Register the data logging endpoints on the projects server."""
    # Imported here: the server logger builds on the client logger, which imports this module.
    from station.datalog.cover import LogCover
    from station.datalog.server_logging import ServerLogs

    grants = Grants(Path(manager.directory) / ".datalog" / "grants.json")
    plans = SyncPlans(Path(manager.directory) / ".datalog" / "sync.json")
    archive = SyncedLogs(Path(manager.directory))
    server_logs = ServerLogs(manager, Path(manager.directory) / ".datalog" / "server.json")

    def permitted(name: str, project: str) -> bool:
        if not sessions.accounts:
            return True
        account = sessions.accounts.get(name)
        return (
            account is not None
            and account.role in _OPERATOR_ROLES
            and (not account.projects or project in account.projects)
        )

    app.state.log_cover = LogCover(
        manager,
        Path(manager.directory) / ".datalog" / "clients.json",
        plans,
        server_logs,
        permitted,
    )
    app.state.server_logs = server_logs

    @contextlib.asynccontextmanager
    async def removal(project: str) -> AsyncIterator[None]:
        async with archive.closed(project):
            await asyncio.to_thread(server_logs.pause, project)
            # A PC still logging reports again within seconds, should the deletion fail.
            await asyncio.to_thread(app.state.log_cover.forget_project, project)
            try:
                yield
            except BaseException:
                server_logs.resume(project)
                raise
            try:
                server_logs.forget(project)
                plans.forget(project)
                grants.forget(project)
            except OSError:
                log.exception("Cannot forget the data logging of %s", project)

    manager.removals.append(removal)

    def project_id(raw: Any) -> str:
        if not isinstance(raw, str) or not is_safe_id(raw):
            raise Reply(400, "Invalid project")
        if raw not in manager.entries:
            raise Reply(404, "Unknown project")
        return raw

    def allowed(user: dict[str, Any], project: str) -> None:
        if user["role"] not in _OPERATOR_ROLES:
            raise Reply(403, "Operator access required to log data")
        if user.get("projects") and project not in user["projects"]:
            raise Reply(403, "Not assigned to this project")

    def grant_user(request: Request, project: str) -> tuple[str, dict[str, Any]]:
        authorization = request.headers.get("authorization", "")
        token = authorization.removeprefix("Bearer ") if authorization.startswith("Bearer ") else ""
        grant = grants.find(token)
        if grant is None:
            raise Reply(401, "Logging access ended. Save the logging settings again on this PC.")
        if grant["project"] != project:
            raise Reply(403, "This grant is for another project")
        if not sessions.accounts:
            user: dict[str, Any] = {"name": grant["user"], "role": "engineer", "local": True}
        else:
            account = sessions.accounts.get(grant["user"])
            if account is None:
                raise Reply(401, "The account that turned logging on no longer exists")
            user = {"name": grant["user"], "role": account.role, "local": False}
            if account.projects:
                user["projects"] = account.projects
        allowed(user, project)
        return token, {**user, "client": grant["client"]}

    def engineer(request: Request, project: str) -> None:
        user = sessions.identify(request).user
        if user.get("projects") and project not in user["projects"]:
            raise Reply(403, "Not assigned to this project")
        if not can_engineer(user):
            raise Reply(403, "Engineer access required")

    @app.post("/api/datalog/grants")
    async def issue(request: Request) -> Response:
        identity = sessions.identify(request)
        body = await json_body(request)
        if not identity.valid():
            raise Reply(401, "Session expired")
        project, client = project_id(wire.field(body, "project")), wire.field(body, "client")
        if not isinstance(client, str) or not is_safe_id(client):
            raise Reply(400, "Invalid client")
        allowed(identity.user, project)
        return Json({"token": grants.issue(identity.user["name"], project, client)})

    @app.get("/api/datalog/{project}/check")
    async def check(project: str, request: Request) -> Response:
        token, user = grant_user(request, project_id(project))
        grants.activate(token)
        return Json({"user": user["name"], "role": user["role"], "client": user["client"]})

    @app.get("/api/datalog/{project}/samples")
    async def samples(project: str, request: Request) -> Response:
        _, user = grant_user(request, project_id(project))
        worker = manager.entries[project].worker
        if worker is None:
            raise Reply(409, "Project is not running.")
        params = {
            key: request.query_params[key]
            for key in ("since", "rate", "epoch")
            if key in request.query_params
        }
        user = {key: value for key, value in user.items() if key != "client"}
        try:
            upstream = await worker.http.get(
                "/api/datalog/samples", params=params, headers=worker.headers(user)
            )
        except httpx.HTTPError:
            raise Reply(409, "Project is not running.") from None
        return Response(upstream.content, upstream.status_code, media_type="application/json")

    @app.post("/api/datalog/{project}/upload")
    async def upload(project: str, request: Request) -> Response:
        _, user = grant_user(request, project_id(project))
        try:
            chunks = parse_upload(await json_body(request, UPLOAD_LIMIT))
        except InputError as error:
            raise Reply(400, str(error)) from None
        try:
            done = await archive.accept(project, user["client"], chunks)
        except OSError:
            raise Reply(507, "Server cannot store logged data. Check its storage.") from None
        plans.contact(project, user["client"], synced=wire.now())
        return Response(status_code=204, headers={"X-UptimeHMI-Ack": str(done)})

    @app.post("/api/datalog/{project}/presence")
    async def presence(project: str, request: Request) -> Response:
        """A client's sign of life: what it should log and whether it does."""
        project = project_id(project)
        _, user = grant_user(request, project)
        body = await json_body(request)
        name, state = wire.field(body, "name"), wire.field(body, "state")
        if (
            not isinstance(name, str)
            or not 0 < len(name) <= 64
            or has_control(name)
            or state not in _LOG_STATES
        ):
            raise Reply(400, "Invalid client report")
        try:
            app.state.log_cover.report(
                project, user["client"], user["name"], name, state, wire.field(body, "config")
            )
        except InputError as error:
            raise Reply(400, str(error)) from None
        return Response(status_code=204)

    @app.get("/api/datalog/{project}/plan")
    async def plan(project: str, request: Request) -> Response:
        """A client's regular check-in: it reports its queued batches and learns when to send them."""
        project = project_id(project)
        _, user = grant_user(request, project)
        pending = request.query_params.get("pending", "0")
        plans.contact(
            project,
            user["client"],
            pending=int(pending) if pending.isdigit() and len(pending) < 10 else 0,
        )
        return Json(plans.plan(project))

    @app.get("/api/datalog/{project}/source")
    async def source(project: str, request: Request) -> Response:
        """The PLC connection a client needs to log straight from the PLC."""
        project = project_id(project)
        grant_user(request, project)
        entry = manager.entries[project]
        document = entry.live["project"] if entry.worker and entry.live else entry.saved
        if document is None:
            raise Reply(409, "Cannot read the project")
        opc = document["opc"]
        approved = manager.approved(project)
        needed = source_endpoints(opc)
        folder = manager.directory / project / "opc-client"
        return Json(
            {
                "opc": opc,
                "approved": all(endpoint in approved for endpoint in needed),
                "trusted": await asyncio.to_thread(trusted_certificates, folder),
            }
        )

    @app.get("/api/datalog/{project}/server")
    async def overview(project: str, request: Request) -> Response:
        project = project_id(project)
        user = sessions.identify(request).user
        if user.get("projects") and project not in user["projects"]:
            raise Reply(403, "Not assigned to this project")
        return Json(
            {
                **plans.plan(project),
                "clients": plans.clients(project),
                "logging": server_logs.status(project),
            }
        )

    @app.post("/api/datalog/{project}/schedule")
    async def schedule(project: str, request: Request) -> Response:
        project = project_id(project)
        engineer(request, project)
        every = wire.field(await json_body(request), "every")
        if isinstance(every, bool) or every not in SYNC_EVERY:
            raise Reply(400, "Choose continuous sync or every 15 min, 1 h, 6 h or 24 h")
        return Json(plans.schedule(project, int(every)))

    @app.post("/api/datalog/{project}/fill-in")
    async def fill_in(project: str, request: Request) -> Response:
        project = project_id(project)
        engineer(request, project)
        cover = wire.field(await json_body(request), "cover")
        if not isinstance(cover, bool):
            raise Reply(400, "Choose whether the server logs for a PC that stopped")
        return Json(plans.fill_in(project, cover))

    @app.post("/api/datalog/{project}/sync-now")
    async def sync_now(project: str, request: Request) -> Response:
        project = project_id(project)
        engineer(request, project)
        return Json(plans.request(project))

    @app.post("/api/datalog/{project}/server-logging")
    async def server_logging(project: str, request: Request) -> Response:
        project = project_id(project)
        engineer(request, project)
        try:
            status = await asyncio.to_thread(
                server_logs.configure, project, await json_body(request)
            )
        except InputError as error:
            raise Reply(400, str(error)) from None
        return Json(status)

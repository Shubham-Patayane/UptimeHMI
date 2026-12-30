"""Web addresses of the sequence hosts: `/api/sequence-hosts` for panels, `/api/sequence-host` for
the client PCs themselves.

Client PCs authenticate with a machine token an engineer issued from that PC's panel. Operators
authorise starts on a host PC with a run grant, like data logging grants. The rules for moving a
host are in `assignments.py`."""

import asyncio
from pathlib import Path
from typing import Any

from fastapi import FastAPI, Request
from fastapi.responses import Response

from station.core import wire
from station.core.wire import InputError
from station.datalog import Grants
from station.sequences.assignments import OPERATOR_ROLES, Assignments
from station.sequences.copy_routes import install_copy_routes
from station.sequences.host_reports import parse_entries, parse_report, pc_name
from station.sequences.registry import SERVER, Registry
from station.sequences.visits import Visits
from station.server.replies import Json, Reply, json_body
from station.server.sessions import Sessions, can_engineer
from station.storage.audit import append_entries
from station.sync.config import is_safe_id


def install_sequence_hosts(app: FastAPI, manager: Any, sessions: Sessions) -> Assignments:
    """Register the sequence host endpoints on the projects server."""
    folder = Path(manager.directory) / ".sequences"
    registry = Registry(folder)
    hosts = Assignments(
        manager, sessions, registry, Grants(folder / "grants.json"), Visits(folder / "people.json")
    )
    manager.sequence_host = registry.label
    manager.on_started = hosts.started
    manager.removals.append(hosts.removal)
    app.state.sequence_hosts = registry
    _panel_routes(app, hosts)
    _machine_routes(app, hosts)
    return hosts


def _project_id(hosts: Assignments, raw: Any) -> str:
    if not isinstance(raw, str) or not is_safe_id(raw):
        raise Reply(400, "Invalid project")
    if raw not in hosts.manager.entries:
        raise Reply(404, "Unknown project")
    return raw


def _operator(user: dict[str, Any]) -> None:
    if user["role"] not in OPERATOR_ROLES:
        raise Reply(403, "Operator access required to start or stop sequences")


def _panel_routes(app: FastAPI, hosts: Assignments) -> None:
    """What people do in a panel: see the host, move it, stop a run, pair a PC."""
    registry, sessions = hosts.registry, hosts.sessions

    def member(request: Request, project: str) -> dict[str, Any]:
        user = sessions.identify(request).user
        if user.get("projects") and project not in user["projects"]:
            raise Reply(403, "Not assigned to this project")
        return user

    @app.get("/api/sequence-hosts/{project}")
    async def show(project: str, request: Request) -> Response:
        project = _project_id(hosts, project)
        member(request, project)
        await hosts.reconcile(project)
        return Json(hosts.status(project))

    @app.post("/api/sequence-hosts/{project}/assign")
    async def assign(project: str, request: Request) -> Response:
        project = _project_id(hosts, project)
        user = member(request, project)
        target = wire.field(await json_body(request), "host")
        if not can_engineer(user):
            raise Reply(403, "Engineer access required")
        if not isinstance(target, str) or (target != SERVER and target not in registry.clients):
            raise Reply(400, "Choose this server or a paired PC")
        return Json(await hosts.assign(project, target, user["name"]))

    @app.post("/api/sequence-hosts/{project}/stop")
    async def relay_stop(project: str, request: Request) -> Response:
        project = _project_id(hosts, project)
        user = member(request, project)
        _operator(user)
        return Json(hosts.relay_stop(project, user["name"]), 202)

    @app.post("/api/sequence-hosts/{project}/grants")
    async def issue_grant(project: str, request: Request) -> Response:
        project = _project_id(hosts, project)
        user = member(request, project)
        body = await json_body(request)
        _operator(user)
        client = wire.field(body, "client")
        if not isinstance(client, str) or client not in registry.clients:
            raise Reply(400, "This PC is not paired as a sequence host")
        return Json({"token": hosts.grants.issue(user["name"], project, client)})

    @app.post("/api/sequence-hosts/{project}/visit")
    async def visit(project: str, request: Request) -> Response:
        """Lets the person at a panel go on with the screens of that PC when the server is off."""
        project = _project_id(hosts, project)
        user = member(request, project)
        client = wire.field(await json_body(request), "client")
        if not isinstance(client, str) or client not in registry.clients:
            raise Reply(400, "This PC is not paired")
        return Json({"ticket": hosts.visits.ticket(user, project, client)})

    @app.post("/api/sequence-hosts/clients")
    async def pair(request: Request) -> Response:
        user = sessions.identify(request).user
        body = await json_body(request)
        if not can_engineer(user):
            raise Reply(403, "Engineer access required to pair a PC")
        client = wire.field(body, "client")
        if not isinstance(client, str) or not is_safe_id(client):
            raise Reply(400, "Invalid client")
        try:
            name = pc_name(body.get("name"))
        except InputError as error:
            raise Reply(400, str(error)) from None
        if any(
            record["name"].lower() == name.lower()
            for other, record in registry.clients.items()
            if other != client
        ):
            raise Reply(409, "Another paired PC already uses this name")
        return Json({"token": registry.register(client, name)})


def _machine_routes(app: FastAPI, hosts: Assignments) -> None:
    """What a paired client PC asks by itself, with its machine token."""
    registry, sessions, grants = hosts.registry, hosts.sessions, hosts.grants

    def machine(request: Request) -> str:
        authorization = request.headers.get("authorization", "")
        client = registry.client_of(
            authorization.removeprefix("Bearer ") if authorization.startswith("Bearer ") else ""
        )
        if client is None:
            raise Reply(
                401,
                "This PC is not paired as a sequence host. Pair it again from its Sequences page.",
            )
        return client

    def grant_user(token: Any, project: str, client: str) -> dict[str, Any]:
        grant = grants.find(token) if isinstance(token, str) else None
        if grant is None or grant["project"] != project or grant["client"] != client:
            raise Reply(401, "Run access ended. Sign in on this PC again.")
        if not sessions.accounts:
            user: dict[str, Any] = {"name": grant["user"], "role": "engineer"}
        else:
            account = sessions.accounts.get(grant["user"])
            if account is None or (account.projects and project not in account.projects):
                raise Reply(401, "The account that authorised this PC no longer has access")
            user = {"name": grant["user"], "role": account.role}
        _operator(user)
        grants.activate(token)
        return user

    install_copy_routes(
        app, hosts, lambda request, project: (_project_id(hosts, project), machine(request))
    )

    @app.post("/api/sequence-host/{project}/authorize")
    async def authorize(project: str, request: Request) -> Response:
        client = machine(request)
        project = _project_id(hosts, project)
        return Json(grant_user(wire.field(await json_body(request), "grant"), project, client))

    @app.post("/api/sequence-host/sync")
    async def sync(request: Request) -> Response:
        client = machine(request)
        body = await json_body(request, 256 * 1024)
        raw = wire.field(body, "projects")
        if not isinstance(raw, dict) or len(raw) > 64 or any(not is_safe_id(key) for key in raw):
            raise Reply(400, "Invalid host report")
        try:
            reports = {key: parse_report(value) for key, value in raw.items()}
        except InputError as error:
            raise Reply(400, str(error)) from None
        hosted = await hosts.sync(client, reports)
        return Json({"client": client, "name": registry.name(client), "projects": hosted})

    @app.post("/api/sequence-host/{project}/journal")
    async def journal(project: str, request: Request) -> Response:
        client = machine(request)
        project = _project_id(hosts, project)
        if registry.assignment(project)["host"] != client:
            raise Reply(403, "This PC is not the sequence host for this project")
        try:
            entries = parse_entries(await json_body(request, 256 * 1024))
        except InputError as error:
            raise Reply(400, str(error)) from None
        name = registry.name(client)
        stored = [{**entry, "detail": f"{entry['detail']} · host {name}"} for entry in entries]
        try:
            done = await asyncio.to_thread(
                append_entries, str(hosts.manager._database(project)), stored, client
            )
        except (OSError, RuntimeError) as error:
            raise Reply(507, f"Cannot store activity: {error}") from None
        return Json({"ack": done})

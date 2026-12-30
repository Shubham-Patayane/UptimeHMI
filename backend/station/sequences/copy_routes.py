"""How a client PC keeps its own copy of a project, and gives back what the server missed."""

from collections.abc import Callable
from typing import Any

import httpx
from fastapi import FastAPI, Request
from fastapi.responses import Response

from station.core import wire
from station.core.wire import InputError
from station.runtime.client_side import MISSED_LIMIT
from station.sequences.assignments import Assignments
from station.sequences.host_reports import parse_missed
from station.server.replies import Json, Reply, json_body


def install_copy_routes(
    app: FastAPI, hosts: Assignments, machine: Callable[[Request, str], tuple[str, str]]
) -> None:
    """`machine` gives the checked project and the client PC that asks."""
    registry = hosts.registry

    def host_pc(request: Request, project: str) -> tuple[str, str]:
        project, client = machine(request, project)
        if registry.assignment(project)["host"] != client:
            raise Reply(403, "This PC does not run this project")
        return project, client

    @app.post("/api/sequence-host/{project}/document")
    async def document(project: str, request: Request) -> Response:
        project, client = host_pc(request, project)
        copy = hosts.documents.copy(project, client)
        if copy is None:
            raise Reply(409, "Project is not running.")
        return Json(copy)

    @app.post("/api/sequence-host/{project}/visitor")
    async def visitor(project: str, request: Request) -> Response:
        """Who is behind a ticket a panel on that PC was given."""
        project, client = machine(request, project)
        ticket = wire.field(await json_body(request), "ticket")
        user = hosts.visits.redeem(ticket, project, client)
        if user is None:
            raise Reply(401, "This sign-in is no longer valid")
        return Json(user)

    @app.post("/api/sequence-host/{project}/missed")
    async def missed(project: str, request: Request) -> Response:
        project, _ = host_pc(request, project)
        try:
            found: dict[str, Any] = parse_missed(await json_body(request, MISSED_LIMIT))
        except InputError as error:
            raise Reply(400, str(error)) from None
        worker = hosts.manager.entries[project].worker
        if worker is None:
            raise Reply(409, "Project is not running.")
        try:
            answer = await worker.http.post(
                "/internal/missed",
                headers={**worker.headers(), "content-type": "application/json"},
                content=wire.dumps(found),
            )
            answer.raise_for_status()
        except httpx.HTTPError:
            raise Reply(409, "The project did not take the history. Try again.") from None
        return Json(None)

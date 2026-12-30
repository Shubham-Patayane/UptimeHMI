"""One list of the client PCs of this server: which are alive, which are lost, what the server covers."""

from typing import Any

from fastapi import FastAPI, Request
from fastapi.responses import Response

from station.core import wire
from station.sequences.registry import SERVER
from station.server.replies import Json, Reply, json_body
from station.server.sessions import Sessions, can_engineer


def client_list(manager: Any, registry: Any, cover: Any) -> list[dict[str, Any]]:
    """Merge the PCs known from logging reports with the PCs paired to run sequences."""
    clients: dict[str, dict[str, Any]] = {}

    def client(key: str, name: str, online: bool, seen: int | None) -> dict[str, Any]:
        item = clients.setdefault(
            key, {"id": key, "name": name, "online": False, "seen": None, "projects": {}}
        )
        item["online"] = item["online"] or online
        item["seen"] = max(item["seen"] or 0, seen or 0) or None
        return item

    def job(item: dict[str, Any], project: str) -> dict[str, Any]:
        status = manager.entries[project].status()
        return item["projects"].setdefault(
            project,
            {
                "id": project,
                "name": status["name"],
                "running": status["state"] == "running",
                "logging": None,
                "sequences": None,
            },
        )

    for found in cover.status():
        if found["project"] not in manager.entries:
            continue
        item = client(found["client"], found["name"], found["online"], found["seen"])
        job(item, found["project"])["logging"] = {
            key: found[key] for key in ("enabled", "state", "cover")
        }
    for key, record in registry.clients.items():
        item = client(key, record["name"], registry.online(key), registry.seen.get(key))
        # The name an engineer gave the PC wins over its network name.
        item["name"] = record["name"]
    for project in manager.entries:
        host = registry.assignment(project)["host"]
        if host == SERVER:
            continue
        item = client(host, registry.name(host), registry.online(host), registry.seen.get(host))
        report = registry.reports.get(project)
        job(item, project)["sequences"] = {
            "run": registry.run_state(project)[0],
            "last": report["run"]["status"] if report else None,
            "takeover": live.get("takeover") if (live := manager.entries[project].live) else None,
        }
    return [
        {**item, "projects": list(item["projects"].values())}
        for item in sorted(clients.values(), key=lambda item: (item["name"].lower(), item["id"]))
    ]


def install_clients(app: FastAPI, manager: Any, sessions: Sessions) -> None:
    """Register the clients overview on the projects server."""

    def engineer(request: Request) -> None:
        user = sessions.identify(request).user
        if not can_engineer(user) or user.get("projects"):
            raise Reply(403, "Server engineer access required")

    @app.get("/api/clients")
    async def show(request: Request) -> Response:
        engineer(request)
        return Json(client_list(manager, app.state.sequence_hosts, app.state.log_cover))

    @app.post("/api/clients/forget")
    async def forget(request: Request) -> Response:
        """Stop filling in for a PC that was removed. It is listed again if it ever reports."""
        engineer(request)
        body = await json_body(request)
        project, client = wire.field(body, "project"), wire.field(body, "client")
        if not isinstance(project, str) or not isinstance(client, str):
            raise Reply(400, "Invalid client")
        known = {(item["project"], item["client"]): item for item in app.state.log_cover.status()}
        found = known.get((project, client))
        if found is None:
            raise Reply(404, "Unknown client")
        if found["online"]:
            raise Reply(409, "This PC is connected. Turn logging off on the PC instead.")
        app.state.log_cover.forget(project, client)
        return Json(client_list(manager, app.state.sequence_hosts, app.state.log_cover))

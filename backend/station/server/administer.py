"""What the projects page may ask for: create, start, stop or delete a project."""

import logging
from typing import Any

from fastapi import Request
from fastapi.responses import Response

from station.core import wire
from station.server.replies import Json, Reply, json_body
from station.server.sessions import is_admin
from station.sync.config import is_safe_id

log = logging.getLogger("uptime_hmi")
_BAD_ID = "Use 1–40 lowercase letters, digits, underscores or hyphens. Start with a letter or digit and avoid device names."


async def administer(
    manager: Any, request: Request, context_valid: Any, user: dict[str, Any]
) -> Response:
    """One action of the projects page: create, start, stop or delete a project."""
    command = await json_body(request)
    if not context_valid():
        raise Reply(401, "Session expired")
    if manager.closing:
        raise Reply(503, "Request cancelled")
    project_id = wire.field(command, "id")
    if not isinstance(project_id, str) or not is_safe_id(project_id):
        raise Reply(400, _BAD_ID)
    action = command.get("action")
    if action == "create":
        if project_id in manager.entries:
            raise Reply(409, "This panel ID is already in use.")
        folder = command.get("folder") or None
        if folder and not is_admin(user):
            raise Reply(403, "Only an admin can choose a project folder.")
        try:
            manager.create(project_id, command.get("name"), folder)
        except wire.InputError as error:
            raise Reply(400, str(error)) from None
        except OSError as error:
            raise Reply(507, f"Cannot create the project: {error.strerror or error}") from None
    entry = manager.entries.get(project_id)
    if entry is None:
        raise Reply(404, "Unknown project")
    if entry.stopping:
        raise Reply(409, "Still stopping. Try again shortly.")
    if entry.starting:
        raise Reply(409, "Still starting. Try again shortly.")
    if action == "stop":
        if entry.worker is None:
            raise Reply(409, "Project is not running.")
        await manager.refresh([entry])
        if entry.status()["sequence"]:
            raise Reply(409, "Finish or stop the sequence in the station first.")
        manager._remember(entry.id, None)
        manager.stop(entry)
    elif action in ("start", "create"):
        if entry.worker:
            raise Reply(409, "Already running.")
        if entry.saved is None:
            raise Reply(409, entry.error)
        entry.crashes.clear()
        await manager.start(entry)
        await manager.folders.started(entry, user)
        await manager.refresh([entry])
    elif action == "delete":
        if not is_admin(user):
            raise Reply(403, "Only an admin can delete a project.")
        if entry.worker:
            raise Reply(409, "Stop the project before deleting it.")
        phrase = f"delete/{entry.status()['name']}"
        if command.get("confirm") != phrase:
            raise Reply(400, f"Type {phrase} to delete this project.")
        try:
            await manager.delete(entry)
        except OSError as error:
            log.warning("Cannot delete %s: %s", project_id, error)
            raise Reply(
                409,
                "A file of this project is still in use. Close programs that have it open and try again.",
            ) from None
        log.warning("Project %s deleted by %s", project_id, user["name"])
        if manager.record:
            address = request.client.host if request.client else None
            manager.record(
                "project-deleted",
                user=user["name"],
                role=user["role"],
                address=address,
                project=project_id,
            )
    else:
        raise Reply(400, "Unknown project action")
    return Json(manager.listed(entry))

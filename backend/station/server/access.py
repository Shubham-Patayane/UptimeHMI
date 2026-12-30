"""Who may use the settings of one project on the projects server."""

from typing import Any

from fastapi import Request

from station.server.replies import Reply
from station.server.sessions import Sessions, can_engineer


def is_admin(user: dict[str, Any]) -> bool:
    """An administrator, or the person at a server without accounts."""
    return user["role"] == "admin" or bool(user.get("local"))


def project_engineer(
    request: Request, sessions: Sessions, manager: Any, project: str
) -> dict[str, Any]:
    """The signed-in user, who must be an engineer of this project."""
    user = sessions.identify(request).user
    if project not in manager.entries:
        raise Reply(404, "Unknown project")
    if user.get("projects") and project not in user["projects"]:
        raise Reply(403, "Not assigned to this project")
    if not can_engineer(user):
        raise Reply(403, "Engineer access required")
    return user

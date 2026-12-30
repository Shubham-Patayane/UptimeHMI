"""Who may start and stop runs on a client PC, also while the server is unreachable."""

import secrets
from collections.abc import Callable
from typing import Any

from station.client.logger import LinkError
from station.core import wire
from station.sequences.host_link import HostLink, digest

# An operator verified online may start runs on this PC while the server is unreachable for one shift.
OFFLINE_AUTH_MS = 8 * 3600_000
_OPERATOR_ROLES = ("operator", "engineer", "admin")


class RunAccess:
    """Checks run grants. Verified operators are kept in `state["auth"]`, which `save` stores."""

    def __init__(
        self, state: dict[str, Any], save: Callable[[], None], link: Callable[[], HostLink]
    ) -> None:
        self._state = state
        self._save = save
        self._link = link
        # Grants this PC gave out itself, to someone signed in at its own screens.
        self._here: dict[str, tuple[str, dict[str, Any]]] = {}

    def grant_here(self, project: str, user: dict[str, Any]) -> str:
        grant = secrets.token_urlsafe(32)
        self._here[digest(grant)] = (project, {"name": user["name"], "role": user["role"]})
        return grant

    async def check(
        self, project: str, grant: Any, stopping: bool = False
    ) -> tuple[dict[str, Any], bool]:
        """The operator behind a run grant. Checked with the server when it answers; otherwise a
        verification from the last OFFLINE_AUTH_MS is accepted. Returns (user, offline).

        To stop, an operator this PC verified at any time is accepted without asking the server: a
        server that does not answer must never delay a stop."""
        if not isinstance(grant, str) or not grant:
            raise LinkError("Sign in as an operator on this PC", denied=True)
        key = digest(grant)
        if (own := self._here.get(key)) and own[0] == project:
            return own[1], True
        auth = self._state["auth"]
        cached = auth.get(key)
        known = (
            cached is not None
            and cached["project"] == project
            and cached["role"] in _OPERATOR_ROLES
        )
        if stopping and known:
            return {"name": cached["user"], "role": cached["role"]}, True
        try:
            link = self._link()
            user = await link.authorize(project, grant)
        except LinkError as error:
            if error.denied:
                if auth.pop(key, None) is not None:
                    self._save()
                raise
            if not known:
                raise LinkError(
                    "The server is unreachable and this sign-in was never confirmed on this PC",
                    denied=True,
                ) from None
            if wire.now() - cached["verified"] >= OFFLINE_AUTH_MS:
                raise LinkError(
                    "The server is unreachable and the offline authorisation on this PC expired. "
                    "Sign in again once the server is back.",
                    denied=True,
                ) from None
            return {"name": cached["user"], "role": cached["role"]}, True
        if user.get("role") not in _OPERATOR_ROLES:
            raise LinkError("Operator access required to start or stop sequences", denied=True)
        now = wire.now()
        auth = {k: v for k, v in auth.items() if now - v["verified"] < OFFLINE_AUTH_MS}
        auth[key] = {
            "user": user["name"],
            "role": user["role"],
            "project": project,
            "verified": now,
        }
        self._state["auth"] = auth
        self._save()
        return {"name": user["name"], "role": user["role"]}, False

    def expiry(self, grant: Any) -> int | None:
        cached = self._state["auth"].get(digest(grant)) if isinstance(grant, str) else None
        return cached["verified"] + OFFLINE_AUTH_MS if cached else None

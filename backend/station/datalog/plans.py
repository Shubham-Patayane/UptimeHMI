"""When each client PC sends its rows, and which PC may do so."""

import hashlib
import secrets
from pathlib import Path
from typing import Any

from station.core import wire
from station.storage.files import load_json, save_json


def _digest(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


class SyncPlans:
    """When each project's clients send their logged rows, plus what each client last reported."""

    def __init__(self, file: Path) -> None:
        self.file = file
        self._plans = load_json(file)
        # project -> client -> {seen, pending, synced}; contacts are live state and not kept on disk.
        self.contacts: dict[str, dict[str, dict[str, Any]]] = {}

    def plan(self, project: str) -> dict[str, Any]:
        saved = self._plans.get(project)
        return {
            "every": 0,
            "request": 0,
            "cover": True,
            **(saved if isinstance(saved, dict) else {}),
        }

    def _set(self, project: str, **changes: Any) -> dict[str, Any]:
        self._plans[project] = {**self.plan(project), **changes}
        save_json(self.file, self._plans)
        return self.plan(project)

    def forget(self, project: str) -> None:
        self.contacts.pop(project, None)
        if self._plans.pop(project, None) is not None:
            save_json(self.file, self._plans)

    def schedule(self, project: str, every: int) -> dict[str, Any]:
        return self._set(project, every=every)

    def fill_in(self, project: str, cover: bool) -> dict[str, Any]:
        """Whether the server logs for a PC of this project that stopped."""
        return self._set(project, cover=cover)

    def request(self, project: str) -> dict[str, Any]:
        return self._set(project, request=wire.now())

    def contact(self, project: str, client: str, **changes: Any) -> None:
        clients = self.contacts.setdefault(project, {})
        # `seen` is this contact, so it follows `changes`: an older stored time must not win.
        clients[client] = {
            **{"pending": 0, "synced": None},
            **clients.get(client, {}),
            **changes,
            "seen": wire.now(),
        }

    def clients(self, project: str) -> list[dict[str, Any]]:
        return [
            {"client": client, **state}
            for client, state in sorted(self.contacts.get(project, {}).items())
        ]


class Grants:
    """Logging grants a signed-in operator issued to one client for one project. Only hashes are stored."""

    def __init__(self, file: Path) -> None:
        self.file = file
        self._grants: dict[str, dict[str, Any]] = load_json(file)

    def _save(self) -> None:
        save_json(self.file, self._grants)

    def issue(self, user: str, project: str, client: str) -> str:
        token = secrets.token_urlsafe(32)
        self._grants[_digest(token)] = {
            "user": user,
            "project": project,
            "client": client,
            "at": wire.now(),
            "active": False,
        }
        self._save()
        return token

    def find(self, token: str) -> dict[str, Any] | None:
        return self._grants.get(_digest(token)) if token else None

    def forget(self, project: str) -> None:
        kept = {key: held for key, held in self._grants.items() if held["project"] != project}
        if len(kept) < len(self._grants):
            self._grants = kept
            self._save()

    def activate(self, token: str) -> None:
        """The client now holds this grant: older grants for the same client and project end."""
        digest = _digest(token)
        grant = self._grants[digest]
        if grant["active"]:
            return
        self._grants = {
            key: other
            for key, other in self._grants.items()
            if key == digest
            or other["project"] != grant["project"]
            or other["client"] != grant["client"]
        }
        grant["active"] = True
        self._save()

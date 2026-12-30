"""Who uses the panels on which client PC. That PC lets them in again while the server is off."""

import secrets
from pathlib import Path
from typing import Any

from station.core import wire
from station.storage.files import load_json, save_json

_TICKET_MS = 60_000
_PEOPLE = 50


class Visits:
    def __init__(self, file: Path) -> None:
        self._file = file
        # Client PC -> the names of the people who used a panel there, the latest last.
        self._people: dict[str, list[str]] = load_json(file)
        self._tickets: dict[str, tuple[dict[str, Any], str, str, int]] = {}

    def known(self, client: str) -> list[str]:
        return self._people.get(client, [])

    def ticket(self, user: dict[str, Any], project: str, client: str) -> str:
        """A one-time proof, for the client app on that PC, that `user` has this project open there."""
        now = wire.now()
        self._tickets = {key: held for key, held in self._tickets.items() if held[3] > now}
        key = secrets.token_urlsafe(32)
        self._tickets[key] = (user, project, client, now + _TICKET_MS)
        return key

    def redeem(self, key: Any, project: str, client: str) -> dict[str, Any] | None:
        held = self._tickets.pop(key, None) if isinstance(key, str) else None
        if held is None or held[1:3] != (project, client) or held[3] < wire.now():
            return None
        user = held[0]
        names = self.known(client)
        if not user.get("local") and names[-1:] != [user["name"]]:
            others = [name for name in names if name != user["name"]]
            self._people[client] = [*others, user["name"]][-_PEOPLE:]
            save_json(self._file, self._people)
        return {"name": user["name"], "role": user["role"]}

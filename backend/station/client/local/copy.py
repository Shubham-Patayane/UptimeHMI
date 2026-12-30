"""The copy of one project on this PC: the project in its own station database, its custom widgets,
and the people who may use its screens here while the server is off."""

import shutil
from pathlib import Path
from typing import Any

from station.core import wire
from station.server.folder_files import copy_widgets
from station.storage.files import load_json, save_json
from station.storage.journal import Journal


class ProjectCopy:
    def __init__(self, folder: Path) -> None:
        self.folder = folder
        self.database = folder / "station.sqlite"
        self._file = folder / "copy.json"
        # `digest` names the version held; `gap` is since when the server misses history.
        self._state: dict[str, Any] = load_json(self._file)

    def _keep(self, **changes: Any) -> None:
        self._state.update(changes)
        self.folder.mkdir(parents=True, exist_ok=True)
        save_json(self._file, self._state)

    @property
    def digest(self) -> str:
        return self._state.get("digest") or ""

    @property
    def exists(self) -> bool:
        return bool(self.digest) and self.database.is_file()

    @property
    def users(self) -> list[dict[str, str]] | None:
        """None when the server asks nobody to sign in."""
        return self._state.get("users")

    @property
    def gap(self) -> int | None:
        return self._state.get("gap")

    @gap.setter
    def gap(self, since: int | None) -> None:
        if since != self.gap:
            self._keep(gap=since)

    @property
    def cursor(self) -> int:
        """The last activity of this PC's station that was passed on."""
        return self._state.get("cursor") or 0

    @cursor.setter
    def cursor(self, seq: int) -> None:
        if seq != self.cursor:
            self._keep(cursor=seq)

    def create(self, project: dict[str, Any]) -> None:
        """The first copy, before any station uses the database."""
        self.folder.mkdir(parents=True, exist_ok=True)
        journal = Journal(str(self.database))
        try:
            journal.save("project", project)
        finally:
            journal.close()

    def take(self, document: dict[str, Any]) -> None:
        """Keep the rest of a version once the station has its project."""
        widgets = self.folder / "widgets"
        shutil.rmtree(widgets, ignore_errors=True)
        copy_widgets(document["widgets"], self.folder)
        self._keep(digest=document["digest"], users=document["users"])

    def remove(self) -> None:
        """This PC no longer runs the project."""
        shutil.rmtree(self.folder, ignore_errors=True)
        self._state = {}


def body_of(value: Any) -> bytes:
    return wire.dumps(value).encode()


__all__ = ["ProjectCopy", "body_of"]

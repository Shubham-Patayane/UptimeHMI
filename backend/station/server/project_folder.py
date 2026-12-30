"""Keep a readable copy of a project in a folder the administrator picks, so Git can track it.

The folder holds `project.json` and the project's own widgets under `widgets/`. History, alarms,
accounts, passwords and certificates stay in the server's data. A project published in the app is
written to the folder within seconds. A folder changed by someone else, such as by `git pull`, is
never overwritten and never loaded into a running plant by itself: an engineer decides on the page,
or presses Start on a stopped project.

Which folder belongs to which project is in `.project-folders.json` next to the projects, together
with what both sides looked like when they last agreed.
"""

import asyncio
import contextlib
import logging
import threading
from collections.abc import AsyncIterator
from pathlib import Path
from typing import Any

import httpx
from fastapi import FastAPI, Request
from fastapi.responses import Response

from station.core import wire
from station.core.wire import InputError
from station.server.access import is_admin, project_engineer
from station.server.folder_files import (
    PROJECT_FILE,
    Files,
    _mark,
    _place,
    _write,
    parse_files,
    read_folder,
    read_widgets,
    render,
)
from station.server.replies import Json, Reply, json_body
from station.server.sessions import Sessions
from station.storage.audit import append_entries
from station.storage.files import load_json, save_json

log = logging.getLogger("uptime_hmi")
_EVERY_SECONDS = 2.0


class ProjectFolders:
    def __init__(self, manager: Any) -> None:
        self._manager = manager
        self._file = manager.directory / ".project-folders.json"
        self.held: dict[str, dict[str, Any]] = {
            project: held
            for project, held in load_json(self._file).items()
            if isinstance(held, dict) and isinstance(held.get("folder"), str)
        }
        self._states: dict[str, dict[str, Any]] = {}
        self._locks: dict[str, asyncio.Lock] = {}
        self._task: asyncio.Task[None] | None = None
        self._storing = threading.Lock()

    def start(self) -> None:
        self._task = asyncio.create_task(self._run())

    async def stop(self) -> None:
        if self._task:
            self._task.cancel()
            await asyncio.gather(self._task, return_exceptions=True)

    async def _run(self) -> None:
        while True:
            for project in list(self.held):
                entry = self._manager.entries.get(project)
                if entry is None or entry.starting or entry.stopping:
                    continue
                try:
                    async with self._lock(project):
                        await self._compare(entry)
                except Exception:
                    log.exception("Could not compare the folder of %s", project)
            await asyncio.sleep(_EVERY_SECONDS)

    def _lock(self, project: str) -> asyncio.Lock:
        return self._locks.setdefault(project, asyncio.Lock())

    def _remember(self, project: str, held: dict[str, Any] | None) -> None:
        with self._storing:
            changed = {key: value for key, value in self.held.items() if key != project}
            if held is not None:
                changed[project] = held
            save_json(self._file, changed)
            self.held = changed

    @contextlib.asynccontextmanager
    async def removal(self, project: str) -> AsyncIterator[None]:
        """Deleting a project keeps its folder: that belongs to the people who track it with Git."""
        async with self._lock(project):
            yield
            self._states.pop(project, None)
            if project in self.held:
                try:
                    self._remember(project, None)
                except OSError:
                    log.exception("Cannot forget the folder of %s", project)
        self._locks.pop(project, None)

    def _own_widgets(self, project: str) -> Path:
        return self._manager.directory / project / "widgets"

    async def _files(self, entry: Any) -> Files | None:
        """The project as the app has it now. Asks the station itself: the listing may lag behind."""
        project = (await entry.worker.status())["project"] if entry.worker else entry.saved
        if project is None:
            return None
        widgets = await asyncio.to_thread(read_widgets, self._own_widgets(entry.id))
        return {PROJECT_FILE: render(project), **widgets}

    def _agree(self, project: str, app: Files, disk: Files) -> None:
        marks = {"app": _mark(app), "disk": _mark(disk), "files": sorted(app.keys() & disk.keys())}
        held = self.held[project]
        if any(held.get(key) != value for key, value in marks.items()):
            self._remember(project, {**held, **marks})
        self._states[project] = {"state": "saved", "message": "", "both": False}

    async def _compare(self, entry: Any, keep: bool = False) -> None:
        """Write what the app changed. `keep` also replaces what someone changed in the folder."""
        project = entry.id
        if project not in self.held:
            return
        try:
            app = await self._files(entry)
        except httpx.HTTPError, ValueError:
            return
        if app is not None:
            await asyncio.to_thread(self._settle, project, app, keep)

    def _settle(self, project: str, app: Files, keep: bool) -> None:
        held = self.held[project]
        folder = Path(held["folder"])
        both = "app" in held and held["app"] != _mark(app)
        try:
            disk = read_folder(folder)
            if not keep and disk.get(PROJECT_FILE) is None and "disk" in held:
                raise InputError(f"{PROJECT_FILE} is no longer in the folder")
            if not keep and PROJECT_FILE in disk and held.get("disk") != _mark(disk):
                found = parse_files(disk)
                if {**disk, PROJECT_FILE: render(found)} != app:
                    self._states[project] = {"state": "changed", "message": "", "both": both}
                    return
            elif disk != app and (
                PROJECT_FILE not in disk
                or keep
                or {**disk, PROJECT_FILE: render(parse_files(disk))} != app
            ):
                _write(folder, disk, app, held.get("files", ()))
                disk = read_folder(folder)
            self._agree(project, app, disk)
        except ValueError as error:
            self._states[project] = {"state": "unusable", "message": str(error), "both": both}
        except OSError as error:
            log.warning("Folder of %s: %s", project, error)
            text = f"Cannot use the folder: {error.strerror or error}"
            self._states[project] = {"state": "unusable", "message": text, "both": both}

    async def _load(self, entry: Any, user: dict[str, Any]) -> None:
        """Publish what the folder holds, as `user`, through the station's own checks."""
        if entry.worker is None:
            raise InputError("Start the project first")
        project = entry.id
        folder = Path(self.held[project]["folder"])
        disk = await asyncio.to_thread(read_folder, folder)
        found = await asyncio.to_thread(parse_files, disk)
        root = self._own_widgets(project).parent
        before = await asyncio.to_thread(read_widgets, root / "widgets")
        shared = set(self.held[project].get("files", ()))
        # A widget only this server has stays, and is added to the folder. One that was in the
        # folder and is gone from it was removed by someone.
        widgets = {
            path: text
            for path, text in {**before, **disk}.items()
            if path != PROJECT_FILE and (path in disk or path not in shared)
        }
        await asyncio.to_thread(_write, root, before, widgets, before)
        try:
            response = await entry.worker.http.post(
                "/internal/publish", headers=entry.worker.headers(user), json=found, timeout=20
            )
            if response.status_code != 200:
                raise InputError(str(response.json()))
        except BaseException as error:
            await asyncio.to_thread(_write, root, widgets, before, widgets)
            if isinstance(error, httpx.HTTPError):
                raise InputError("The station did not answer. Try again.") from None
            raise
        self._agree(project, {PROJECT_FILE: render(found), **widgets}, disk)

    async def started(self, entry: Any, user: dict[str, Any]) -> None:
        """Someone pressed Start: use the folder when only the folder changed since."""
        if entry.id not in self.held or entry.worker is None:
            return
        async with self._lock(entry.id):
            await self._compare(entry)
            state = self._states.get(entry.id, {})
            if state.get("state") != "changed" or state["both"] or "app" not in self.held[entry.id]:
                return
            try:
                await self._load(entry, user)
            except (InputError, OSError) as error:
                log.warning("Did not load the folder of %s: %s", entry.id, error)
                return
        await self._log(entry.id, user, "Loaded project folder")

    async def _log(self, project: str, user: dict[str, Any], action: str) -> None:
        detail = self.held[project]["folder"]
        entries = [{"actor": user["name"], "action": action, "detail": detail}]
        await asyncio.to_thread(append_entries, str(self._manager._database(project)), entries)

    def show(self, project: str) -> dict[str, Any]:
        held = self.held.get(project)
        if held is None:
            return {"folder": None, "state": "off", "message": "", "both": False}
        waiting = {"state": "waiting", "message": "", "both": False}
        return {"folder": held["folder"], **self._states.get(project, waiting)}

    async def change(self, entry: Any, user: dict[str, Any], body: Any) -> None:
        action, project = wire.field(body, "action"), entry.id
        async with self._lock(project):
            if action == "set":
                folder = await asyncio.to_thread(
                    _place, self._manager, project, wire.field(body, "folder")
                )
                self._remember(project, {"folder": str(folder)})
                await self._compare(entry)
                await self._log(project, user, "Set project folder")
                return
            if project not in self.held:
                raise InputError("This project has no folder")
            if action == "remove":
                await self._log(project, user, "Stopped using project folder")
                self._remember(project, None)
                self._states.pop(project, None)
            elif action == "load":
                await self._load(entry, user)
                await self._log(project, user, "Loaded project folder")
            elif action == "keep":
                await self._compare(entry, keep=True)
                await self._log(project, user, "Replaced project folder")
            else:
                raise InputError("Unknown action")

    def open(self, project_id: str, text: Any) -> tuple[Path, dict[str, Any] | None, Files]:
        """For a new project: its folder, and the project the folder holds already, if any."""
        folder = _place(self._manager, project_id, text)
        files = read_folder(folder)
        return folder, parse_files(files) if PROJECT_FILE in files else None, files

    def adopt(self, project_id: str, folder: Path) -> None:
        self._remember(project_id, {"folder": str(folder)})


def install_project_folders(app: FastAPI, manager: Any, sessions: Sessions) -> None:
    def allowed(request: Request, project: str) -> dict[str, Any]:
        return project_engineer(request, sessions, manager, project)

    @app.get("/api/project-folder/{project}")
    async def show(project: str, request: Request) -> Response:
        allowed(request, project)
        return Json(manager.folders.show(project))

    @app.post("/api/project-folder/{project}")
    async def change(project: str, request: Request) -> Response:
        user = allowed(request, project)
        body = await json_body(request)
        # The server reads and writes wherever this points, so only an administrator chooses it.
        if wire.field(body, "action") in ("set", "remove") and not is_admin(user):
            raise Reply(403, "Admin access required")
        try:
            await manager.folders.change(manager.entries[project], user, body)
        except InputError as error:
            raise Reply(400, str(error)) from None
        except OSError as error:
            raise Reply(507, f"Cannot use this folder: {error.strerror or error}") from None
        return Json(manager.folders.show(project))

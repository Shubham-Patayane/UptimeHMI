"""Create, start, stop and watch project stations.

Which projects run, and which of them hold a PLC connection, is kept in `.recovery.json`, so a
server that restarts brings the same projects back. Sequences are never resumed.
"""

import asyncio
import contextlib
import logging
import os
import secrets
import shutil
import sqlite3
import stat
import tempfile
import time
from collections.abc import Awaitable, Callable
from contextlib import AbstractAsyncContextManager
from pathlib import Path
from typing import Any

import httpx

from station.core import wire
from station.core.project import DEMO_PROJECT, parse_project
from station.opc import approved_endpoints
from station.server.folder_files import copy_widgets
from station.server.plc_access import tell_worker
from station.server.project_folder import ProjectFolders
from station.server.uptime_log import UptimeLog
from station.server.worker_link import (
    Entry,
    Worker,
    _real_directory,
    project_endpoints,
)
from station.server.worker_start import start_worker
from station.storage.files import load_json, save_json
from station.storage.journal import Journal
from station.sync.config import is_safe_id

log = logging.getLogger("uptime_hmi")
_CRASH_WINDOW_MS = 5 * 60_000
_CRASH_LIMIT = 3
# Stations started at the same time after a server restart; each start is mostly processor work.
_RECOVERY_STARTS = max(2, min(8, (os.cpu_count() or 4) // 2))


def _move(source: Path, target: Path) -> None:
    """Windows refuses this for a moment while a virus scanner or the indexer reads the new files."""
    for wait in (0.05, 0.1, 0.2, 0.4, 0.8):
        try:
            source.rename(target)
            return
        except PermissionError:
            time.sleep(wait)
    source.rename(target)


class Manager:
    def __init__(self, directory: str | os.PathLike[str], endpoints: str | None = None) -> None:
        self.directory = Path(directory)
        self._endpoints = project_endpoints(endpoints)
        self.directory.mkdir(parents=True, exist_ok=True)
        # The lock lives for the process lifetime, including while all projects are stopped.
        self._lock = sqlite3.connect(
            self.directory / "owner.sqlite",
            timeout=0,
            isolation_level=None,
            check_same_thread=False,
        )
        try:
            self._lock.execute("BEGIN EXCLUSIVE")
        except sqlite3.Error:
            self._lock.close()
            raise RuntimeError("Projects directory already in use or unavailable") from None
        self.entries: dict[str, Entry] = {}
        self.folders = ProjectFolders(self)
        self.closing = False
        # Set when the server begins to shut down: recovery starts no further projects.
        self.closing_soon = False
        # Called with the ID of each project that started; set by the sequence hosts.
        self.on_started: Callable[[str], Awaitable[None]] | None = None
        # Each wraps the deletion of a project: it lets go of the project's files (or refuses with a Reply),
        # then forgets its settings for the project, or carries on when the deletion failed.
        self.removals: list[Callable[[str], AbstractAsyncContextManager[None]]] = [
            self.folders.removal
        ]
        # Notes who deleted a project; set to the sign-in log.
        self.record: Callable[..., None] | None = None
        for leftover in self.directory.glob(".deleting-*"):
            shutil.rmtree(leftover, ignore_errors=True)
        self.uptime = UptimeLog(
            self.directory / ".uptime.json",
            lambda: {entry.id: entry.status() for entry in self.entries.values()},
        )
        self._recovery_file = self.directory / ".recovery.json"
        self._addresses_file = self.directory / ".plc-addresses.json"
        # PLC addresses an administrator approved on the page, per project.
        self.addresses: dict[str, list[str]] = {
            project: [url for url in urls if isinstance(url, str)]
            for project, urls in load_json(self._addresses_file).items()
            if isinstance(urls, list)
        }
        # Running projects -> whether their PLC connection was wanted.
        self._running: dict[str, bool] = {
            project: connected is True
            for project, connected in load_json(self._recovery_file).items()
        }
        # Name of the client PC hosting a project's sequences ("" = this server); set by the sequence hosts.
        self.sequence_host: Callable[[str], str] = lambda _: ""
        for item in sorted(self.directory.iterdir()):
            if not is_safe_id(item.name) or not _real_directory(item):
                continue
            entry = self.entries[item.name] = Entry(item.name)
            try:
                entry.saved = self._load_saved(item.name)
            except Exception:
                log.exception("Cannot read project %s", item.name)
                entry.error = "Cannot read project. Check the server log and storage."

    def _remember(self, project_id: str, connected: bool | None) -> None:
        """Note that a project runs (and whether it is connected), or with None that it was stopped."""
        if connected is None:
            self._running.pop(project_id, None)
        else:
            self._running[project_id] = connected
        try:
            save_json(self._recovery_file, self._running)
        except OSError:
            log.exception("Cannot store which projects run")

    async def recover(self) -> None:
        """Start the projects that ran when the server last stopped, a few at a time."""
        wanted = [
            entry
            for project in self._running
            if (entry := self.entries.get(project)) and entry.saved is not None
        ]
        for entry in wanted:
            entry.starting = True
        slots = asyncio.Semaphore(_RECOVERY_STARTS)

        async def one(entry: Entry) -> None:
            async with slots:
                if self.closing_soon:
                    entry.starting = False
                    return
                await self.start(entry)
                if entry.worker is None and not self.closing_soon:
                    await self.start(entry)

        await asyncio.gather(*(one(entry) for entry in wanted))
        if wanted:
            log.info(
                "Restarted %d of %d projects after a server restart",
                sum(entry.worker is not None for entry in wanted),
                len(wanted),
            )

    async def _reconnect(self, entry: Entry, worker: Worker) -> None:
        """Reopen the PLC connection a project held before its station or the server went down."""
        try:
            response = await worker.http.post(
                "/internal/connect", headers=worker.headers(), timeout=5
            )
            response.raise_for_status()
            entry.linked = True
        except httpx.HTTPError:
            log.exception("Could not reconnect the PLC of %s", entry.id)

    def approved(self, project_id: str) -> list[str]:
        return approved_endpoints(self._extra_endpoints(project_id))

    def _extra_endpoints(self, project_id: str) -> str:
        fixed = self._endpoints.get(project_id, "")
        return ",".join(filter(None, [fixed, *self.addresses.get(project_id, [])]))

    def set_addresses(self, project_id: str, urls: list[str]) -> None:
        changed = {**self.addresses, project_id: urls}
        save_json(self._addresses_file, {key: held for key, held in changed.items() if held})
        self.addresses = changed

    async def tell_addresses(self, entry: Entry) -> None:
        await tell_worker(entry, "endpoints", self.approved(entry.id))

    def _database(self, project_id: str) -> Path:
        folder = self.directory / project_id
        file = folder / "station.sqlite"
        if not _real_directory(folder) or not stat.S_ISREG(os.lstat(file).st_mode):
            raise RuntimeError("Invalid project store")
        return file

    def _load_saved(self, project_id: str) -> dict[str, Any]:
        uri = f"{self._database(project_id).resolve().as_uri()}?mode=ro"
        db = sqlite3.connect(uri, uri=True)
        try:
            row = db.execute("SELECT payload FROM settings WHERE key = 'project'").fetchone()
        finally:
            db.close()
        return parse_project(wire.loads(row[0]) if row else None)

    def create(self, project_id: str, name: Any, folder: Any = None) -> None:
        """With a `folder` that holds a project, the new one starts as that project."""
        place, found, files = self.folders.open(project_id, folder) if folder else (None, None, {})
        saved = found or parse_project({**DEMO_PROJECT, "name": name})
        temporary = Path(tempfile.mkdtemp(prefix=".creating-", dir=self.directory))
        try:
            journal = Journal(str(temporary / "station.sqlite"))
            try:
                journal.save("project", saved)
            finally:
                journal.close()
            if found:
                copy_widgets(files, temporary)
            _move(temporary, self.directory / project_id)
        except BaseException:
            shutil.rmtree(temporary, ignore_errors=True)
            raise
        self.entries[project_id] = Entry(project_id, saved)
        if place:
            self.folders.adopt(project_id, place)

    async def delete(self, entry: Entry) -> None:
        """Remove a stopped project and everything the server keeps for it. All of it or nothing: the
        folder is first moved aside in one step, which fails while anything still uses a file in it.
        """
        project = entry.id
        aside = self.directory / f".deleting-{secrets.token_hex(8)}"
        # Shown as stopping meanwhile, which also refuses a start.
        entry.stopping = asyncio.ensure_future(asyncio.sleep(0))
        try:
            async with contextlib.AsyncExitStack() as stack:
                for removal in self.removals:
                    await stack.enter_async_context(removal(project))
                await asyncio.to_thread(_move, self.directory / project, aside)
                del self.entries[project]
        finally:
            entry.stopping = None
        self._remember(project, None)
        self.uptime.forget(project)
        # An approval must not carry over to a later project with the same ID.
        try:
            self.set_addresses(project, [])
        except OSError:
            log.exception("Cannot forget the PLC addresses of %s", project)
        # What a virus scanner still holds is removed at the next server start.
        await asyncio.to_thread(shutil.rmtree, aside, True)

    async def _spawn(self, project_id: str) -> tuple[Worker, dict[str, Any]]:
        return await start_worker(
            self._database(project_id),
            project_id,
            self.directory / project_id / "opc-client",
            self._extra_endpoints(project_id),
            self.sequence_host(project_id),
        )

    async def start(self, entry: Entry) -> None:
        entry.starting = True
        try:
            try:
                worker, live = await self._spawn(entry.id)
            except Exception:
                log.exception("Could not start %s", entry.id)
                entry.error = "Could not start. Check project storage and the server log."
                return
            entry.linked = False
            connected = self._running.get(entry.id, False)
            if connected:
                await self._reconnect(entry, worker)
                # The status from before would show the PLC as not connected for a moment.
                with contextlib.suppress(httpx.HTTPError, ValueError):
                    live = await worker.status()
        finally:
            entry.starting = False
        if self.closing:
            await worker.stop()
            return
        self._remember(entry.id, connected)
        entry.worker, entry.live, entry.error = worker, live, None
        entry.watch = asyncio.get_running_loop().create_task(self._watch(entry, worker))
        if self.on_started:
            await self.on_started(entry.id)

    async def _watch(self, entry: Entry, worker: Worker) -> None:
        """Keep the listing fresh and restart a worker that exits without being asked to."""
        exited = asyncio.ensure_future(worker.process.wait())
        try:
            while not exited.done():
                await asyncio.wait({exited}, timeout=1)
                if not exited.done():
                    with contextlib.suppress(httpx.HTTPError, ValueError):
                        entry.live = live = await worker.status()
                        # Only a change counts: a reconnect that failed keeps the wish to connect.
                        if (connected := live["opc"] != "off") != entry.linked:
                            entry.linked = connected
                            self._remember(entry.id, connected)
        finally:
            exited.cancel()
        if entry.worker is not worker:
            return
        entry.worker, entry.live, entry.watch = None, None, None
        await worker.close()
        with contextlib.suppress(Exception):
            entry.saved = self._load_saved(entry.id)
        if self.closing or entry.stopping or self.entries.get(entry.id) is not entry:
            return
        now = wire.now()
        entry.crashes = [at for at in entry.crashes if now - at < _CRASH_WINDOW_MS] + [now]
        if len(entry.crashes) > _CRASH_LIMIT:
            log.error("Project %s keeps failing; not restarting", entry.id)
            entry.error = "Stopped after repeated failures. Check the server log."
            return
        log.warning(
            "Project %s stopped unexpectedly (exit %s); restarting",
            entry.id,
            worker.process.returncode,
        )
        await self.start(entry)

    def stop(self, entry: Entry) -> asyncio.Task[None] | None:
        worker = entry.worker
        if worker is None:
            return entry.stopping
        # Detach before the first await: no new requests can reach a draining station.
        entry.worker = None
        if entry.live:
            entry.saved = entry.live["project"]
        entry.live = None
        if entry.watch:
            entry.watch.cancel()
            entry.watch = None

        async def drain() -> None:
            try:
                await worker.stop()
            except Exception:
                log.exception("Could not stop %s cleanly", entry.id)
                entry.error = "Could not disconnect cleanly. Check the server log."
            finally:
                with contextlib.suppress(Exception):
                    entry.saved = self._load_saved(entry.id)
                entry.stopping = None

        entry.stopping = asyncio.get_running_loop().create_task(drain())
        return entry.stopping

    async def refresh(self, entries: list[Entry] | None = None) -> None:
        async def one(entry: Entry) -> None:
            worker = entry.worker
            if worker is None:
                return
            with contextlib.suppress(httpx.HTTPError, ValueError):
                live = await worker.status()
                if entry.worker is worker:
                    entry.live = live

        await asyncio.gather(*(one(entry) for entry in entries or self.entries.values()))

    def listed(self, entry: Entry) -> dict[str, Any]:
        """A project as the Control room shows it."""
        return {**entry.status(), "uptime": self.uptime.spans(entry.id)}

    def active_sequence(self) -> bool:
        return any(entry.status()["sequence"] for entry in self.entries.values())

    def end_streams(self) -> bool:
        if self.active_sequence():
            log.error("Finish or stop active sequences in the stations before shutting down.")
            return False
        for entry in self.entries.values():
            for closing in entry.streams:
                closing.set()
        return True

    async def close(self) -> None:
        if self.closing:
            return
        await self.refresh()
        if self.active_sequence():
            raise RuntimeError(
                "Finish or stop active sequences in the stations before shutting down."
            )
        # A project still starting sees `closing` once its worker is up and stops it itself.
        self.closing = True
        tasks = [self.stop(entry) for entry in self.entries.values()]
        await asyncio.gather(*(task for task in tasks if task), return_exceptions=True)
        self._lock.close()

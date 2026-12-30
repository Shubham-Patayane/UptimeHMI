"""Sequence host on a client PC: runs the sequences of the projects the server assigned to this PC.

Runs inside the client launcher next to the data logger, on its own asyncio thread. For each
assigned project it caches the published program and OPC UA mapping on disk, keeps its own OPC UA
session to the PLC (with this PC's own certificate and trust store) and executes the program at
the station tick, so a run starts and continues without the server.

This PC runs a project's sequences only while it is the confirmed host: the server listed the
project for this PC without a pending change. When the server asks to move the host, this PC
stops offering runs, and releases only once no run is active. Activity is journaled locally and
uploaded to the project's activity log in order, without duplicates, whenever the server answers.
"""

import asyncio
import contextlib
import hashlib
import json
import logging
import socket
import threading
import time
from collections.abc import Coroutine
from pathlib import Path
from typing import TYPE_CHECKING, Any

from station.client.logger import LinkError
from station.core.wire import InputError
from station.opc import OpcLink, identity, offline
from station.sequences.host_auth import RunAccess
from station.sequences.host_journal import LocalJournal
from station.sequences.host_link import HostLink, LinkFactory
from station.sequences.host_sync import SYNC_SECONDS, ServerSync
from station.sequences.hosted import Hosted, OpcFactory
from station.sequences.runner import Runner

if TYPE_CHECKING:
    from station.client.local import LocalStations

log = logging.getLogger("uptime_hmi")
TICK_SECONDS = 0.5


class SequenceHost:
    """All projects one server assigned to this PC, plus the loopback actions the panel calls."""

    def __init__(
        self,
        folder: Path,
        origin: str,
        client: str,
        verify: Any = True,
        link: LinkFactory | None = None,
        opc: OpcFactory | None = None,
        name: str | None = None,
        stations: bool = False,
    ) -> None:
        """With `stations` this PC also runs a copy of each project, see `client/local`."""
        self.folder = folder
        self.origin, self.client = origin, client
        self.name = name or socket.gethostname()
        self._link_factory: LinkFactory = link or (lambda token: HostLink(origin, verify, token))
        self._opc_factory: OpcFactory = opc or (
            lambda endpoints: OpcLink(endpoints, folder / "opc-client")
        )
        store = folder / "sequences" / hashlib.sha256(origin.encode()).hexdigest()[:16]
        self.state_file = store / "host.json"
        self.state = self._load()
        self.journal = LocalJournal(store / "journal.sqlite")
        self.hosted = {
            project: Hosted(project, cache, self.journal, self._opc_factory)
            for project, cache in self.state["projects"].items()
        }
        self.link: HostLink | None = None
        self.server = {"state": "starting", "error": None, "lastSync": None}
        self._access = RunAccess(self.state, self.save, self.ensure_link)
        self._sync = ServerSync(self)
        self.local: LocalStations | None = None
        if stations:
            # Imported here: the stations build on this package.
            from station.client.local import LocalStations as Stations

            self.local = Stations(self, store / "stations")
        self._loop: asyncio.AbstractEventLoop | None = None
        self._thread: threading.Thread | None = None
        self._tasks: list[asyncio.Task[None]] = []

    # --- persistence ---------------------------------------------------------------------------

    def _load(self) -> dict[str, Any]:
        try:
            data = json.loads(self.state_file.read_text(encoding="utf-8"))
        except OSError, ValueError:
            data = {}
        data = data if isinstance(data, dict) else {}
        return {
            "token": data.get("token") if isinstance(data.get("token"), str) else "",
            "projects": data.get("projects") if isinstance(data.get("projects"), dict) else {},
            "auth": data.get("auth") if isinstance(data.get("auth"), dict) else {},
        }

    def save(self) -> None:
        self.state["projects"] = {project: hosted.cache for project, hosted in self.hosted.items()}
        self.state_file.parent.mkdir(parents=True, exist_ok=True)
        temporary = self.state_file.with_suffix(".tmp")
        temporary.write_text(json.dumps(self.state, indent=2), encoding="utf-8")
        # Windows refuses a replace while a scanner briefly holds the previous file open.
        for attempt in range(20):
            try:
                temporary.replace(self.state_file)
                return
            except PermissionError:
                if attempt == 19:
                    raise
                time.sleep(0.05)

    @property
    def paired(self) -> bool:
        return bool(self.state["token"])

    # --- thread and loop -----------------------------------------------------------------------

    def start(self) -> None:
        self._loop = asyncio.new_event_loop()
        self._thread = threading.Thread(
            target=self._loop.run_forever, name="sequence-host", daemon=True
        )
        self._thread.start()
        self.call(self._begin())

    async def _begin(self) -> None:
        # Apart from each other: a server that does not answer must never hold up a sequence.
        self._tasks = [asyncio.create_task(self._run()), asyncio.create_task(self._keep_in_step())]
        if self.local:
            await self.local.begin()

    def call[T](self, work: Coroutine[Any, Any, T], timeout: float = 15) -> T:
        """Run `work` on the host's loop from another thread (loopback API, launcher window)."""
        assert self._loop is not None
        return asyncio.run_coroutine_threadsafe(work, self._loop).result(timeout)

    def stop(self) -> None:
        if self._loop is None:
            self.journal.close()
            return
        with contextlib.suppress(Exception):
            self.call(self.close(), 40)
        self._loop.call_soon_threadsafe(self._loop.stop)
        if self._thread:
            self._thread.join(10)
        self.journal.close()

    async def close(self) -> None:
        for task in self._tasks:
            task.cancel()
        await asyncio.gather(*self._tasks, return_exceptions=True)
        if self.local:
            await self.local.close()
        for hosted in self.hosted.values():
            if hosted.runner.running:
                hosted.stop_run(self.name, "client app closed")
            if hosted.opc and hosted.takeover:
                # The PLC frees control at once, and shows that nothing was interrupted.
                await hosted.lease.finish(hosted.opc, hosted.takeover)
            await hosted.shut_down()
        if self.link:
            await self.link.close()

    async def _run(self) -> None:
        """The station clock: PLC readings, sequences and the heartbeat."""
        loop = asyncio.get_running_loop()
        while True:
            started = loop.time()
            try:
                self.tick()
            except Exception:
                log.exception("Sequence host step failed")
            await asyncio.sleep(max(0.05, TICK_SECONDS - (loop.time() - started)))

    async def _keep_in_step(self) -> None:
        """Exchange assignments, reports and activity with the server."""
        while True:
            delay = SYNC_SECONDS
            try:
                delay = await self._sync.sync_once()
                await self._sync.upload_once()
            except Exception:
                log.exception("Exchange with the server failed")
            await asyncio.sleep(delay)

    def new_hosted(self, project: str) -> Hosted:
        """A project the server just gave to this PC; its program follows with the same answer."""
        empty = {"version": 0, "releasing": False}
        return Hosted(project, empty, self.journal, self._opc_factory)

    def keep_logins(self, hosted: Hosted, logins: dict[str, Any]) -> None:
        """Store the PLC sign-ins beside this PC's certificate, where the data logger finds them too."""
        try:
            changed = identity.save_logins(self.folder / "opc-client", logins)
        except OSError:
            log.exception("Cannot store the PLC sign-in")
            return
        if changed and hosted.opc and not hosted.runner.running:
            hosted.opc.retry(reopen=True)
        if changed and self.local:
            self._later(self.local.logins_changed(hosted.project))

    def _later(self, work: Coroutine[Any, Any, None]) -> None:
        task = asyncio.ensure_future(work)
        self._tasks = [held for held in self._tasks if not held.done()] + [task]

    def tick(self) -> None:
        for hosted in list(self.hosted.values()):
            hosted.tick()

    # --- authorisation and loopback actions ----------------------------------------------------

    def ensure_link(self) -> HostLink:
        if not self.paired:
            raise LinkError("This PC is not paired as a sequence host", denied=True)
        if self.link is None:
            self.link = self._link_factory(self.state["token"])
        return self.link

    async def authorise(self, project: str, grant: Any) -> dict[str, Any]:
        user, offline_check = await self._access.check(project, grant)
        return {**user, "offline": offline_check, "expires": self._access.expiry(grant)}

    def grant_here(self, project: str, user: dict[str, Any]) -> str:
        """A run grant for someone signed in at this PC's own screens."""
        return self._access.grant_here(project, user)

    async def visit(self, project: str, ticket: Any) -> dict[str, Any]:
        """Remember who uses this project here, so their window can go on without the server."""
        address = self.local.show(project) if self.local else None
        if self.local is None or address is None:
            raise InputError("This project does not run on this PC")
        user = await self.ensure_link().visitor(project, ticket)
        return {"address": address, "key": self.local.screens.people.key(user, project)}

    @property
    def server_off(self) -> bool:
        """This PC has projects to run and its server does not answer."""
        return bool(self.hosted) and self.server["state"] == "offline"

    def own_screens(self, project: str) -> str | None:
        """This PC's own page of a project, or of all its projects when none is named."""
        if not self.local or not self.local.screens.origin:
            return None
        project = project or (next(iter(self.hosted)) if len(self.hosted) == 1 else "")
        if project and project not in self.hosted:
            return None
        return f"{self.local.screens.origin}/projects{f'/{project}/#screens' if project else ''}"

    async def start_run(self, project: str, grant: Any) -> dict[str, Any]:
        user, offline_check = await self._access.check(project, grant)
        # Checked after every await: the assignment may have changed meanwhile.
        hosted = self.hosted.get(project)
        if hosted is None:
            raise InputError("This PC is not the sequence host of this project")
        how = "authorised offline" if offline_check else "authorised by the server"
        if hosted.starting:
            raise InputError("Sequence already starting")
        hosted.starting = True
        try:
            await hosted.announce_start()
            if self.hosted.get(project) is not hosted:
                raise InputError("This PC is not the sequence host of this project")
            hosted.start_run(user, how)
        finally:
            hosted.starting = False
        return self.status(project)

    async def stop_run(self, project: str, grant: Any) -> dict[str, Any]:
        user, _ = await self._access.check(project, grant, stopping=True)
        return self.stop_local(project, user["name"], "on this PC")

    def stop_local(self, project: str, actor: str, how: str) -> dict[str, Any]:
        hosted = self.hosted.get(project)
        if hosted is None or not hosted.runner.running:
            raise InputError("No running sequence")
        hosted.stop_run(actor, how)
        return self.status(project)

    async def stop_all(self, actor: str) -> int:
        """The launcher window's Stop: physical access to this PC is the authorisation."""
        stopped = 0
        for hosted in self.hosted.values():
            if hosted.runner.running:
                hosted.stop_run(actor, "Stop in the client app window")
                stopped += 1
        return stopped

    async def pair(self, token: Any) -> dict[str, Any]:
        """Keep the machine token an engineer issued for this PC once the server accepts it."""
        if not isinstance(token, str) or not 20 <= len(token) <= 128:
            raise LinkError("Pairing token missing", denied=True)
        trial = self._link_factory(token)
        try:
            reply = await trial.sync({"projects": {}})
        finally:
            await trial.close()
        if reply.get("client") != self.client:
            raise LinkError("This pairing was issued for another PC", denied=True)
        if self.link:
            await self.link.close()
            self.link = None
        self.state["token"] = token
        self.save()
        return {"client": self.client, "name": reply.get("name")}

    async def describe(self, project: str) -> dict[str, Any]:
        return self.status(project)

    def status(self, project: str) -> dict[str, Any]:
        hosted = self.hosted.get(project)
        base = {
            "client": self.client,
            "name": self.name,
            "paired": self.paired,
            "server": dict(self.server),
            "screens": self.local.show(project) if self.local else None,
            "stationProblem": self.local.problem(project) if self.local else "",
            "journalPending": self.journal.pending(project),
            "entries": self.journal.recent(project),
        }
        if hosted is None:
            return {
                **base,
                "assigned": False,
                "host": False,
                "releasing": False,
                "problem": None,
                "sequence": None,
                "run": Runner().state,
                "runId": "",
                "opc": offline(),
            }
        return {**base, **hosted.status}

    async def overview(self) -> list[str]:
        return self.summary()

    def summary(self) -> list[str]:
        lines = []
        for project, hosted in self.hosted.items():
            line = f"{project}: sequences hosted here · {hosted.runner.state['status']}"
            if hosted.runner.running:
                line += f" · step {hosted.runner.state['step']}"
            if hosted.cache["releasing"]:
                line += " · handing over"
            lines.append(line)
        return lines

    async def sync_once(self) -> float:
        return await self._sync.sync_once()

    async def upload_once(self) -> None:
        await self._sync.upload_once()

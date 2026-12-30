"""Sequence hosts on the projects server: which machine runs each project's sequences.

One owner: a project's sequences run on exactly one host, this server (the default) or one paired
client PC. A client host runs them even while the server is unreachable, so ownership only moves
by handshake:

* server → PC: the station stops accepting starts first (in the same step that reports whether a
  run is active, which refuses the move), then the PC becomes the host.
* PC → anything: the change is stored as pending. The PC stops offering runs when it sees it and
  releases only once it reports no active run. A PC that is offline keeps its assignment until it
  reconnects and releases. Only then does the new host (and for the server, the station) run.

While the PC is gone, the station can stand in for it, but only where the PLC itself referees who
is in control (`control.py`, `takeover.py`). The assignment stays with the PC meanwhile.

Client PCs authenticate with a machine token an engineer issued from that PC's panel. Operators
authorise starts on a host PC with a run grant, like data logging grants.
"""

import contextlib
import logging
import secrets
from collections.abc import AsyncIterator, Callable
from typing import Any

import httpx

from station.core import wire
from station.datalog import Grants
from station.opc.mapping import source_endpoints
from station.sequences.documents import Documents
from station.sequences.registry import ONLINE_MS, SERVER, Registry
from station.sequences.visits import Visits
from station.server.plc_access import client_logins, trusted_certificates
from station.server.replies import Reply
from station.server.sessions import Sessions
from station.storage.audit import append_entries

log = logging.getLogger("uptime_hmi")
STOP_TTL_MS = 30_000
OPERATOR_ROLES = ("operator", "engineer", "admin")


class Assignments:
    """Moves the sequences of a project between this server and the paired PCs, and keeps the
    station of the project informed."""

    def __init__(
        self,
        manager: Any,
        sessions: Sessions,
        registry: Registry,
        grants: Grants,
        visits: Visits,
    ) -> None:
        self.manager = manager
        self.sessions = sessions
        self.registry = registry
        self.grants = grants
        self.visits = visits
        self.documents = Documents(manager, sessions, visits)
        # The last values of tags of other projects, for a PC that runs this one; set by the tag share.
        self.shared_tags: Callable[[str], dict[str, Any] | None] = lambda _: None

    def audit(self, project: str, actor: str, action: str, detail: str) -> None:
        append_entries(
            str(self.manager._database(project)),
            [{"actor": actor, "action": action, "detail": detail}],
        )

    def project_document(self, project: str) -> dict[str, Any] | None:
        entry = self.manager.entries[project]
        return entry.live["project"] if entry.worker and entry.live else entry.saved

    def client_run(self, project: str) -> dict[str, Any]:
        """The host PC's last run, with the role its operator has now: the server may only go on by
        itself for someone who still may run sequences."""
        run = self.registry.last_run(project)
        if not run:
            return {}
        if not self.sessions.accounts:
            return {**run, "role": "engineer" if run["by"] else ""}
        account = self.sessions.accounts.get(run["by"])
        allowed = (
            account is not None
            and account.role in OPERATOR_ROLES
            and (not account.projects or project in account.projects)
        )
        return {**run, "role": account.role if account and allowed else ""}

    async def started(self, project: str) -> None:
        """A station that just started does not know its host PC's last run yet."""
        if self.registry.assignment(project)["host"] != SERVER:
            async with self.registry.lock:
                with contextlib.suppress(httpx.HTTPError, ValueError, KeyError):
                    await self.tell_station(project)

    @contextlib.asynccontextmanager
    async def removal(self, project: str) -> AsyncIterator[None]:
        async with self.registry.lock:
            host = self.registry.assignment(project)["host"]
            # It may be running the plant right now, even while the project is stopped here.
            if host != SERVER and self.registry.online(host):
                raise Reply(
                    409,
                    f"{self.registry.name(host)} runs the sequences of this project. "
                    "Make this server the sequence host before deleting it.",
                )
            yield
            try:
                self.registry.forget(project)
                self.grants.forget(project)
            except OSError:
                log.exception("Cannot forget the sequence host of %s", project)

    async def tell_station(self, project: str) -> bool | None:
        """Push the assignment and the host PC's run state to a running station. Returns whether it is
        running a sequence, None when no station is running (a station reads the assignment when it starts
        and blocks manual PLC writes until the first run state arrives)."""
        entry = self.manager.entries[project]
        worker = entry.worker
        if worker is None:
            return None
        label = self.registry.label(project)
        run, ttl = self.registry.run_state(project)
        response = await worker.http.post(
            "/internal/sequence-host",
            headers=worker.headers(),
            timeout=5,
            json={"host": label, "run": run, "ttl": ttl, "client": self.client_run(project)},
        )
        response.raise_for_status()
        self.registry.pushed[project] = (run, wire.now())
        if entry.live is not None and entry.worker is worker:
            entry.live["sequenceHost"] = label
        return bool(response.json()["running"])

    def outdated(self, project: str, client: str) -> bool:
        """Whether the station needs a push after this PC's sync: a new host label, a changed run state, or
        a run state that would expire there before the next push (the station blocks on expiry)."""
        entry = self.manager.entries[project]
        if entry.live is not None and entry.live.get("sequenceHost") != self.registry.label(
            project
        ):
            return True
        if self.registry.assignment(project)["host"] != client:
            return False
        last = self.registry.pushed.get(project)
        return (
            last is None
            or last[0] != self.registry.run_state(project)[0]
            or wire.now() - last[1] >= ONLINE_MS // 2
        )

    async def reconcile(self, project: str) -> None:
        """Repair a station that missed a push (e.g. a network error while the server took over)."""
        async with self.registry.lock:
            entry = self.manager.entries[project]
            if (
                entry.worker
                and entry.live
                and entry.live.get("sequenceHost") != self.registry.label(project)
            ):
                with contextlib.suppress(httpx.HTTPError, ValueError, KeyError):
                    await self.tell_station(project)

    async def move_off_server(self, project: str, target: str) -> None:
        """Server → PC. The station refuses starts before the PC can learn it is the host."""
        self.registry.moving[project] = self.registry.name(target)
        try:
            try:
                running = await self.tell_station(project)
            except httpx.HTTPError, ValueError, KeyError:
                running = True
            if not running:
                self.registry.assign(project, target, None)
        finally:
            self.registry.moving.pop(project, None)
        if running:
            with contextlib.suppress(httpx.HTTPError, ValueError, KeyError):
                await self.tell_station(project)
            raise Reply(
                409,
                "A sequence is running on this server, or its station did not answer. "
                "Stop the sequence before moving the host.",
            )

    def status(self, project: str) -> dict[str, Any]:
        assignment = self.registry.assignment(project)
        host, pending = assignment["host"], assignment["pending"]
        report = self.registry.reports.get(project) if host != SERVER else None
        return {
            "host": host,
            "hostName": self.registry.name(host),
            "pending": pending,
            "pendingName": self.registry.name(pending),
            "version": assignment["version"],
            "online": True if host == SERVER else self.registry.online(host),
            "lastSeen": None if host == SERVER else self.registry.seen.get(host),
            "run": report["run"] if report else None,
            "runId": report["runId"] if report else "",
            "opc": report["opc"] if report else None,
            "stopping": bool(self.registry.stops.get(project)),
            "clients": [
                {"id": client, "name": record["name"], "online": self.registry.online(client)}
                for client, record in sorted(
                    self.registry.clients.items(), key=lambda item: item[1]["name"]
                )
            ],
        }

    async def assign(self, project: str, target: str, actor: str) -> dict[str, Any]:
        """Make this server or a paired PC the host; a PC that is the host now must release first."""
        async with self.registry.lock:
            entry = self.manager.entries[project]
            if entry.starting or entry.stopping:
                raise Reply(409, "The project is starting or stopping. Try again shortly.")
            current = self.registry.assignment(project)
            await self.manager.refresh([entry])
            if target == current["host"]:
                if current["pending"] is None:
                    return self.status(project)
                self.registry.assign(project, target, None)
                self.audit(
                    project,
                    actor,
                    "Cancelled sequence host change",
                    f"{self.registry.name(target)} stays the host",
                )
            elif current["host"] == SERVER:
                await self.move_off_server(project, target)
                self.audit(
                    project,
                    actor,
                    "Assigned sequence host",
                    f"this server → {self.registry.name(target)}",
                )
            else:
                self.registry.assign(project, current["host"], target)
                self.audit(
                    project,
                    actor,
                    "Requested sequence host change",
                    f"{self.registry.name(current['host'])} → {self.registry.name(target)} · "
                    f"waits until {self.registry.name(current['host'])} confirms no run is active",
                )
        return self.status(project)

    def relay_stop(self, project: str, actor: str) -> dict[str, Any]:
        """Queue a Stop for the host PC, which reads it with its next report."""
        host = self.registry.assignment(project)["host"]
        report = self.registry.reports.get(project)
        if host == SERVER:
            raise Reply(409, "This server runs the sequences. Use the station's Stop.")
        if not self.registry.online(host):
            raise Reply(
                409, f"{self.registry.name(host)} is offline. Stop the sequence on that PC."
            )
        if report is None or not report["active"]:
            raise Reply(409, "No running sequence")
        now = wire.now()
        queue = [
            stop for stop in self.registry.stops.get(project, []) if now - stop["at"] < STOP_TTL_MS
        ]
        queue.append(
            {"id": secrets.token_hex(8), "actor": actor, "run": report["runId"], "at": now}
        )
        self.registry.stops[project] = queue
        return self.status(project)

    async def sync(self, client: str, reports: dict[str, dict[str, Any]]) -> dict[str, Any]:
        """Take in the reports of a host PC; returns the projects it hosts now."""
        self.registry.seen[client] = wire.now()
        async with self.registry.lock:
            for project, report in reports.items():
                await self._take_report(client, project, report)
            for project in reports:
                if project in self.manager.entries and self.outdated(project, client):
                    with contextlib.suppress(httpx.HTTPError, ValueError, KeyError):
                        await self.tell_station(project)
            # Built under the lock: a PC never sees an assignment the server has not committed.
            return {
                project: self._hosted_item(project, client)
                for project in self.manager.entries
                if self.registry.assignment(project)["host"] == client
            }

    async def _take_report(self, client: str, project: str, report: dict[str, Any]) -> None:
        """Keep one report, and finish a pending move once the PC says no run is active."""
        assignment = self.registry.assignment(project) if project in self.manager.entries else None
        if assignment is None or assignment["host"] != client:
            return
        self.registry.reports[project] = report
        self.registry.remember_run(project, client, report)
        await self._pass_on_acks(project, report["acks"])
        queue = self.registry.stops.get(project, [])
        self.registry.stops[project] = [
            stop
            for stop in queue
            if stop["id"] not in report["stopped"] and wire.now() - stop["at"] < STOP_TTL_MS
        ]
        target = assignment["pending"]
        if (
            target is None
            or not report["release"]
            or report["active"]
            or report["version"] != assignment["version"]
        ):
            return
        self.registry.assign(project, target, None)
        self.audit(
            project,
            self.registry.name(client),
            "Released sequence host",
            f"{self.registry.name(client)} confirmed no run is active · {self.registry.name(target)} is the host",
        )
        if target == SERVER:
            with contextlib.suppress(httpx.HTTPError, ValueError, KeyError):
                await self.tell_station(project)

    async def _pass_on_acks(self, project: str, acks: list[dict[str, Any]]) -> None:
        """Alarms acknowledged on the PC count here too; each is told once."""
        entry = self.manager.entries[project]
        if entry.worker is None or acks == self.registry.acks.get(project, []):
            return
        with contextlib.suppress(httpx.HTTPError):
            answer = await entry.worker.http.post(
                "/internal/acks", headers=entry.worker.headers(), json=acks, timeout=5
            )
            answer.raise_for_status()
            self.registry.acks[project] = acks

    def _hosted_item(self, project: str, client: str) -> dict[str, Any]:
        """What the host PC needs to run the sequences of this project by itself."""
        assignment = self.registry.assignment(project)
        item: dict[str, Any] = {
            "version": assignment["version"],
            "pending": assignment["pending"] is not None,
            "stops": self.registry.stops.get(project, []),
        }
        # Without a readable project the PC keeps its cached copy; it stays the host either way.
        if (document := self.project_document(project)) is not None:
            live = self.manager.entries[project].live or {}
            item.update(
                document=self.documents.digest(project, client),
                shared=self.shared_tags(project),
                acks=live.get("acks") or [],
                shelves=live.get("shelves") or [],
                modbus=document.get("modbus"),
                name=document["name"],
                program=document["program"],
                opc=document["opc"],
                approved=set(source_endpoints(document["opc"]))
                <= set(self.manager.approved(project)),
                takeover=document.get("takeover"),
                trusted=trusted_certificates(self.manager.directory / project / "opc-client"),
                # Only a paired host gets these; it must sign in to the PLC by itself.
                logins=client_logins(
                    self.manager.directory / project / "opc-client", document["opc"]
                ),
            )
        return item

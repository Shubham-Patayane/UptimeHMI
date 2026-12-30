"""One project whose sequences run on this client PC."""

import asyncio
import time
from collections.abc import Callable, Coroutine
from typing import Any

from station.core.tags import find_tag
from station.core.wire import InputError
from station.opc import OpcLink, offline
from station.opc.link_status import unreachable
from station.opc.mapping import role_may_write, source_endpoints
from station.opc.modbus import empty_modbus
from station.opc.modbus_link import ModbusLink
from station.sequences.control import (
    CLIENT,
    SERVER,
    Lease,
    control_digest,
    control_tags,
    program_digest,
)
from station.sequences.host_journal import LocalJournal
from station.sequences.program import parse_program, plc_tags
from station.sequences.runner import Runner, plc_link_problem, plc_readings, sequence_plc_write

# How long the PLC may take to store the first step before a start is refused.
START_SECONDS = 5.0

type OpcFactory = Callable[[list[str]], OpcLink]


class Hosted:
    """One project this PC hosts: cached assignment and program, its PLC session and its runner."""

    def __init__(
        self, project: str, cache: dict[str, Any], journal: LocalJournal, open_link: OpcFactory
    ) -> None:
        self.project = project
        self.cache = cache
        self._journal = journal
        self._open_link = open_link
        self.runner = Runner()
        self.opc: OpcLink | None = None
        self.modbus = ModbusLink()
        self._no_modbus = empty_modbus()
        # Kept by the station this PC runs of the project, for the reports to the server.
        self.station_ready = False
        self.acks: list[dict[str, Any]] = []
        # What the last answer of the server said that only counts while it answers.
        self.from_server: dict[str, Any] = {}
        self.started_by = ""
        self.started_role = ""
        self.active = ""
        self.handled: set[str] = set()
        # The agreement with the server about who may write this PLC; None where a project has none.
        # Settings that change during a run count from the next run on.
        self.takeover: dict[str, Any] | None = cache.get("takeover")
        self.lease = Lease(CLIENT)
        self.running_program = ""
        # An operator pressed Start and the PLC is being told; nothing runs yet.
        self.starting = False

    @property
    def opc_tags(self) -> list[dict[str, Any]]:
        return self.cache["opc"]["tags"] if self.cache.get("opc") else []

    @property
    def modbus_source(self) -> dict[str, Any]:
        return self.cache.get("modbus") or self._no_modbus

    @property
    def mappings(self) -> list[dict[str, Any]]:
        return [*self.opc_tags, *self.modbus_source["tags"]]

    @property
    def problem(self) -> str | None:
        """Why this PC cannot start a run of this project now (other than the PLC), or None."""
        cache = self.cache
        if cache["releasing"]:
            return "The sequence host is moving to another machine. This PC no longer starts runs."
        if not cache.get("program"):
            return "No program received from the server yet"
        try:
            program = parse_program(cache["program"], self.mappings, simulator=False)
        except InputError as error:
            return str(error)
        needs_opc = self.takeover or plc_tags(program, self.opc_tags)
        if needs_opc and not cache.get("approved"):
            return "The server has not approved this OPC UA endpoint"
        return self.control_problem

    @property
    def control_problem(self) -> str | None:
        """Why this PC may not write the PLC now, or None."""
        if self.takeover is None or self.lease.held:
            return None
        if self.lease.owner == SERVER:
            return (
                "The server is in control of the PLC. It hands back once no sequence runs or "
                "waits for a decision there."
            )
        return "Waiting for the PLC to give this PC control"

    def log(self, actor: str, action: str, detail: str) -> None:
        self._journal.add(self.project, actor, action, detail)

    def ensure_links(self) -> None:
        """Follow the project's PLC settings, but never while a sequence uses them."""
        self.ensure_opc()
        if not self.runner.running:
            self.modbus.update(self.modbus_source)

    def stop_links(self) -> None:
        if self.opc:
            self.opc.stop()
        self.modbus.stop()

    async def shut_down(self) -> None:
        if self.opc:
            await self.opc.shut_down()
        await self.modbus.shut_down()

    def _link_problem(self) -> str | None:
        """Why the running sequence cannot go on: a PLC it uses is gone."""
        served = {tag["id"] for tag in self.opc_tags}
        if self.opc is None and self.runner.plc & served:
            return "PLC session closed"
        parts: list[tuple[Any, set[str]]] = [(self.opc, served)] if self.opc else []
        for link, tags in (*parts, *self.modbus.parts):
            if problem := plc_link_problem(link, self.runner, tags):
                return problem
        return None

    def _readings(self) -> dict[str, Any]:
        found = plc_readings(self.opc, self.opc_tags) if self.opc else {}
        return {**found, **self.modbus.values}

    def ensure_opc(self) -> None:
        """Keep a session open to the PLC while this PC is the host and the endpoint is approved."""
        source = self.cache.get("opc")
        wanted = source if source and self.cache.get("approved") else None
        link = self.opc
        wanted_endpoints = source_endpoints(wanted) if wanted else []
        if link is not None and (wanted is None or link.endpoints != wanted_endpoints):
            if self.runner.running:
                return
            link.stop()
            self.opc = link = None
        if wanted is None:
            return
        if link is None:
            self.opc = link = self._open_link(wanted_endpoints)
            link.vouch(self.cache.get("trusted") or [])
            link.connect(wanted)
        elif not self.runner.running:
            link.vouch(self.cache.get("trusted") or [])
            link.update(wanted)

    def tick(self) -> None:
        """One step of the station clock: read the PLC, run the sequence, keep control."""
        self.ensure_links()
        runner = self.runner
        if self.opc is not None:
            self.opc.tick()
        self.modbus.tick()
        if not self.active:
            self.takeover = self.cache.get("takeover")
            self.keep_control()
            return
        if problem := self._link_problem():
            runner.fail(problem)
        elif self.takeover and not self.lease.held:
            runner.fail("The PLC no longer confirms that this PC is in control")
        actor, write = self.started_by, self._writer()
        runner.tick(self._readings(), write)
        if not runner.running:
            self.active = ""
            # No hidden safe-state writes: PLC outputs keep their last written value.
            self.log(actor, "Sequence ended", runner.state["message"])
        self.keep_control()

    def _writer(self) -> Callable[[str, Any], Coroutine[Any, Any, Any]]:
        """Writes to the PLC for the operator who started this run."""
        actor, role = self.started_by, self.started_role
        sequence = self.cache["program"]["name"]

        def write(tag_id: str, value: Any) -> Coroutine[Any, Any, Any]:
            mapping = find_tag(tag_id, self.mappings)
            modbus = tag_id.startswith("mb_")
            link: Any = self.modbus.link_for(tag_id) if modbus else self.opc
            if mapping is None or link is None:
                raise InputError("Only PLC tags are available on a client PC")
            if self.takeover and not self.lease.held:
                raise InputError("The PLC no longer confirms that this PC is in control")
            if not role_may_write(mapping, role):
                reason = f"{role} may not write {mapping['label']}"
                self.log(
                    actor,
                    "PLC write rejected",
                    f"{mapping['label']} ({mapping['id']}) · {reason}",
                )
                raise InputError(reason)
            return sequence_plc_write(
                link,
                mapping,
                value,
                sequence,
                lambda action, detail: self.log(actor, action, detail),
            )

        return write

    def keep_control(self) -> None:
        """Send this PC's heartbeat and the step it runs to the PLC."""
        if self.opc and self.takeover:
            runner = self.runner
            step = runner.state["step"] if runner.running else int(self.starting)
            self.lease.tick(self.opc, self.takeover, True, step)

    async def announce_start(self) -> None:
        """Have the PLC hold step 1 before the sequence runs. If this PC then dies at any moment, the
        server sees that a sequence was interrupted. The caller sets `starting` around this and
        `start_run`, so that the PLC keeps the step in between."""
        deadline = time.monotonic() + START_SECONDS
        self._check_start()
        while self.takeover and not self.lease.shows(1):
            self._check_start()
            if time.monotonic() > deadline:
                raise InputError(
                    "The PLC did not store the running step, so the server could not take over. "
                    "Nothing was started. Check the takeover tags."
                )
            self.keep_control()
            await asyncio.sleep(0.05)

    @property
    def opc_state(self) -> str:
        """The state of the PLC session. A PLC the sequence or the agreement about control needs
        counts, others of the project do not."""
        if self.opc is None:
            return "off"
        status, source = self.opc.status, self.cache.get("opc")
        needed = control_tags(self.takeover)
        if program := self.cache.get("program"):
            needed |= plc_tags(program, self.opc_tags)
        if status["state"] == "online" and source and unreachable(source, status, needed):
            return "retrying"
        return status["state"]

    def _check_start(self) -> None:
        """Raise when something stands in the way of a run."""
        if problem := self.problem:
            raise InputError(problem)
        if self.runner.running:
            raise InputError("Sequence already running")
        program = self.cache["program"]
        if self.takeover or plc_tags(program, self.opc_tags):
            if self.opc_state != "online":
                raise InputError(
                    "This PC has no PLC session. Check the PLC trusts this PC's certificate."
                )
        polled = plc_tags(program, self.modbus_source["tags"])
        if polled and (missing := self.modbus.missing(polled)):
            raise InputError(f"This sequence uses Modbus tags. {missing} is not connected.")

    def start_run(self, user: dict[str, Any], how: str) -> None:
        """Start the program for this operator, unless something stands in the way."""
        self._check_start()
        self.runner.start(self.cache["program"], self.mappings, simulator=False)
        self.started_by, self.started_role, self.active = (
            user["name"],
            user["role"],
            self.runner.run_id,
        )
        self.running_program = program_digest(self.cache["program"])
        self.log(user["name"], "Started sequence", f"{self.cache['program']['name']} · {how}")

    def stop_run(self, actor: str, how: str) -> None:
        self.runner.stop()
        self.active = ""
        self.log(actor, "Stopped sequence", f"{self.cache['program']['name']} · {how}")
        # Tell the PLC at once, so a stopped run never looks like an interrupted one.
        self.keep_control()

    def report(self) -> dict[str, Any]:
        """What the server hears about this project at every sync."""
        runner = self.runner
        return {
            "version": self.cache["version"],
            "active": runner.running,
            "station": self.station_ready,
            "acks": self.acks,
            "release": self.cache["releasing"] and not runner.running and not self.starting,
            "runId": runner.run_id,
            "run": runner.state,
            "stopped": sorted(self.handled),
            "opc": self.opc_state,
            "sequence": (self.cache.get("program") or {}).get("name", ""),
            # What the server needs to stand in for this PC.
            "control": control_digest(self.takeover, self.cache.get("opc")),
            "program": (
                self.running_program
                if runner.running
                else program_digest(self.cache["program"]) if self.cache.get("program") else ""
            ),
            "by": self.started_by,
            "repeats": {str(step): count for step, count in runner.repeats.items()},
        }

    @property
    def status(self) -> dict[str, Any]:
        """What the panel on this PC shows."""
        return {
            "assigned": True,
            "host": not self.cache["releasing"],
            "releasing": self.cache["releasing"],
            "problem": self.problem,
            "sequence": (self.cache.get("program") or {}).get("name"),
            "run": self.runner.state,
            "runId": self.runner.run_id,
            "opc": self.opc.status if self.opc else offline(),
        }

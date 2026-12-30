"""A running project: its connections, journal, sequence and scripts, moved on by `tick` every half second."""

import time
import uuid
from collections.abc import Coroutine
from functools import partial
from typing import Any

from station.alarms.notify import Notifier
from station.automation.script_engine import ScriptEngine
from station.core.project import DEMO_PROJECT, parse_project
from station.opc import OpcLink
from station.opc.drivers import OpcDriver
from station.opc.modbus import empty_modbus
from station.opc.modbus_link import ModbusLink
from station.runtime.client_side import ClientSide
from station.runtime.commands import run_command
from station.runtime.scripts import run_script, script_write, set_script_enabled
from station.runtime.sequence_run import sequence_link_problem, sequence_write
from station.runtime.shared_values import SharedInbox
from station.runtime.skid import SimulatedSkid
from station.runtime.tag_values import live_quality, live_values
from station.sequences.control import program_digest
from station.sequences.runner import Runner
from station.sequences.takeover import Takeover
from station.storage.journal import Journal

HOST_RUNS = ("running", "idle", "unknown")


class Station:
    def __init__(self, path: str, opc: OpcLink | None = None, sync_id: str | None = None) -> None:
        self.opc = opc or OpcLink()
        self.opc_driver = OpcDriver(self.opc)
        self.modbus = ModbusLink()
        self.shared = SharedInbox()
        self.journal = Journal(path, sync_id)
        self.notifier = Notifier(self.journal, lambda: self.project["name"])
        self.journal.on_alarm = self.notifier.alarm
        self.skid = SimulatedSkid()
        self.runner = Runner()
        self.scripts = ScriptEngine(self.script_write, self.journal.log, lambda: self.values)
        saved = self.journal.read("project")
        self.config: dict[str, Any] = {
            "revision": str(uuid.uuid4()),
            "project": parse_project(saved or DEMO_PROJECT),
        }
        self._started_by = ""
        self._started_role = ""
        self._run_id = ""
        # The name of the client PC that hosts this project's sequences; empty while the server does.
        self.sequence_host = ""
        # That PC's run as last reported to the projects server, trusted until `_host_until` (monotonic).
        self._host_run = "unknown"
        self._host_until = 0.0
        # That PC runs this project's scripts too, from its own copy of the project.
        self.host_has_station = False
        # Set when this station is that copy, on the client PC itself.
        self.client_side: ClientSide | None = None
        self.takeover = Takeover(self)
        self._half_tick = False
        self.journal.log("Server", "Simulator started", "Tank reset · no sequence resumed")
        self.journal.sample(self.skid.values, self.project["alarms"], self.quality)

    @property
    def project(self) -> dict[str, Any]:
        return self.config["project"]

    def replace_project(self, project: dict[str, Any]) -> None:
        self.config = {"revision": str(uuid.uuid4()), "project": project}

    def modbus_source(self) -> dict[str, Any]:
        return self.project.get("modbus") or empty_modbus()

    def field_tags(self) -> list[dict[str, Any]]:
        return [*self.project["opc"]["tags"], *self.modbus_source()["tags"]]

    def link_for(self, tag: dict[str, Any]) -> tuple[Any, str]:
        """The connection that writes `tag`, and what to say while it is not connected."""
        if str(tag["id"]).startswith("mb_"):
            return (
                self.modbus.link_for(tag["id"]),
                "Modbus is not connected. Writes are never queued.",
            )
        return self.opc_driver, "PLC not connected. Writes are never queued."

    @property
    def values(self) -> dict[str, Any]:
        return live_values(self)

    @property
    def quality(self) -> dict[str, Any]:
        return live_quality(self)

    def set_host_run(self, run: str, ttl_ms: int) -> None:
        """Record the host PC's run state ("running", "idle" or "unknown"), valid for `ttl_ms`."""
        self._host_run = run if run in HOST_RUNS else "unknown"
        self._host_until = time.monotonic() + max(0, ttl_ms) / 1000

    @property
    def plc_lock(self) -> str:
        """Why manual PLC writes are refused while a client PC hosts the sequences, or "" when allowed.
        Fail-safe: only a fresh idle report from that PC allows them; offline or silent counts as running.
        """
        if self.client_side:
            return self.client_side.lock
        host = self.sequence_host
        if not host or self.takeover.holding:
            return ""
        run = self._host_run if time.monotonic() < self._host_until else "unknown"
        if run == "idle":
            return ""
        if run == "running":
            return f"A sequence is running on {host}; manual PLC writes are blocked until it stops"
        return (
            f"{host} runs this project's sequences and has not confirmed it is idle (offline or not reporting); "
            "manual PLC writes are blocked until it does. If it cannot be reached, stop the sequence on that PC."
        )

    @property
    def scripts_elsewhere(self) -> str:
        """The other machine that runs the scripts now, "" while this station does. As with writes, a
        client PC that does not answer still counts as running, until the PLC puts the server in control.
        """
        if self.client_side:
            return "The server" if self.client_side.scripts_wait else ""
        if self.sequence_host and self.host_has_station and not self.takeover.holding:
            return self.sequence_host
        return ""

    def _halt_outputs(self) -> None:
        self.skid.write("pump", False)
        self.skid.write("drain", False)

    def command(self, user: dict[str, Any], cmd: Any) -> Coroutine[Any, Any, None] | None:
        """Apply a panel command; a PLC write is returned for the caller to await."""
        return run_command(self, user, cmd)

    def script_write(self, name: str, tag_id: str, value: Any) -> Coroutine[Any, Any, Any] | None:
        return script_write(self, name, tag_id, value)

    def run_script(self, user: dict[str, Any], script_id: Any) -> None:
        run_script(self, user, script_id)

    def set_script_enabled(self, user: dict[str, Any], script_id: Any, enabled: Any) -> None:
        set_script_enabled(self, user, script_id, enabled)

    def begin_run(self, actor: str, role: str) -> None:
        """Note who the runner's new run belongs to; its writes follow that role."""
        self._started_by, self._started_role = actor, role
        self._run_id = self.runner.run_id

    def stop_run(self) -> None:
        self.runner.stop()
        self._run_id = ""
        self._halt_outputs()

    def resume_run(self, actor: str, role: str, step: int, run: dict[str, Any]) -> None:
        """Continue the client PC's run on this server; only `Takeover` may decide to."""
        project = self.project
        repeats = {int(key): value for key, value in (run.get("repeats") or {}).items()}
        self.runner.resume(
            project["program"],
            self.field_tags(),
            step,
            repeats,
            run.get("elapsed") or 0,
            run.get("executed") or 0,
        )
        self.begin_run(actor, role)

    def run_record(self) -> dict[str, Any]:
        """This server's own run, in the form a client PC reports its run."""
        state = self.runner.state
        return {
            "program": program_digest(self.project["program"]),
            "by": self._started_by,
            "role": self._started_role,
            "repeats": self.runner.repeats,
            **{key: state[key] for key in ("status", "elapsed", "executed")},
        }

    def tick(self) -> None:
        self.opc_driver.tick()
        held = self.modbus_source()
        self.modbus.update(held)
        self.modbus.tick()
        if problem := sequence_link_problem(self):
            self.runner.fail(problem)
        actor = self._started_by
        self.runner.tick(self.values, partial(sequence_write, self, actor, self._started_role))
        if self._run_id and not self.runner.running:
            self._run_id = ""
            # Only simulator outputs have a halt state; PLC outputs keep their last written value.
            if self.runner.state["status"] == "failed":
                self._halt_outputs()
            self.journal.log(actor, "Sequence ended", self.runner.state["message"])
        self.takeover.tick()
        if self.scripts_elsewhere:
            self.scripts.rest()
        else:
            self.scripts.tick(self.project["scripts"], self.values)
        self.skid.advance()
        self._half_tick = not self._half_tick
        if not self._half_tick:
            self.journal.sample(self.values, self.project["alarms"], self.quality)
        self.notifier.drain()

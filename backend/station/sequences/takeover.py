"""The server standing in for the client PC that runs a project's sequences.

When the PLC says nobody is in control (see `control.py`), the server asks for control. With it,
operators can write the PLC from every panel again, and a sequence the PC left unfinished can be
continued: by an operator, or by itself where an engineer chose that. Once the PC is ready again and
nothing runs or waits for a decision here, the server hands back: when an operator agrees, or by
itself where an engineer chose that.
"""

import time
from typing import Any

from station.core.wire import InputError
from station.sequences.control import (
    NOBODY,
    SERVER,
    Lease,
    control_digest,
    program_digest,
)

# On top of the PLC's own timeout: a client app that restarts quickly simply goes on being in control.
GRACE_SECONDS = 3.0
# The PC's last report still describes the interrupted run when it is at most this old.
RECENT_SECONDS = 20.0
READY_SECONDS = 2.0


class Takeover:
    def __init__(self, station: Any) -> None:
        self._station = station
        self.lease = Lease(SERVER)
        self._claiming = False
        self._standing = False
        self._nobody_since: float | None = None
        self._ready_since: float | None = None
        # The run as the PC (or this server, for its own run) last described it, and when.
        self._run: dict[str, Any] = {}
        self._run_at = float("-inf")
        self._ready_until = 0.0
        self._client_control = ""
        # A sequence that was interrupted and waits for a decision.
        self.offer: dict[str, Any] | None = None

    # --- what the projects server tells ------------------------------------------------------

    def client_report(self, report: dict[str, Any], ttl_ms: int) -> None:
        """The PC's last known run. `ready` says that the PC could take control back now."""
        self._client_control = report.get("control") or ""
        self._station.host_has_station = report.get("station") is True
        self._ready_until = time.monotonic() + ttl_ms / 1000 if report.get("ready") else 0.0
        # While the server is in control, its own run is the one that counts.
        if not self._standing:
            self._run = report
            self._run_at = time.monotonic() - report.get("age", 0) / 1000

    # --- state -------------------------------------------------------------------------------

    @property
    def _settings(self) -> dict[str, Any] | None:
        station = self._station
        # The station on the client PC takes over nothing: that is what the server is for.
        if station.client_side or not station.sequence_host:
            return None
        return station.project.get("takeover")

    @property
    def holding(self) -> bool:
        """True while this server is in control instead of the client PC."""
        return self._standing and self.lease.held and self._settings is not None

    def status(self) -> dict[str, Any] | None:
        if self._settings is None:
            return None
        return {"holding": self.holding, "offer": self.offer, "ready": self.client_ready}

    @property
    def client_ready(self) -> bool:
        """The client PC could take control back now, and nothing here stands in the way."""
        return (
            self.holding
            and self._ready_since is not None
            and time.monotonic() - self._ready_since >= READY_SECONDS
            and self.lease.step_cleared
        )

    def _watched_owner(self) -> int | None:
        link, tag = self._station.opc, self._settings["owner"]  # type: ignore[index]
        status = link.status
        if status["state"] != "online" or tag in status["faults"]:
            return None
        return link.values.get(tag)

    # --- the work ----------------------------------------------------------------------------

    def tick(self) -> None:
        """Runs after the sequence step of each station tick."""
        station, settings = self._station, self._settings
        if settings is None:
            if self._claiming:
                # The PLC notices the missing heartbeat; the tags to say so may be gone.
                self._reset()
            return
        now, running = time.monotonic(), station.runner.running
        if not self._claiming:
            self._watch(now)
        step = (station.runner.state["step"] if running else 0) if self._standing else None
        # An interrupted step stays on the PLC until someone decided, so a restart asks again.
        if self.offer:
            step = None
        self.lease.tick(station.opc, settings, self._claiming, step)
        if not self._claiming:
            return
        if self.lease.held and not self._standing:
            self._begin()
        elif self._standing and not self.lease.held:
            self._lose()
        elif not self._standing and self.lease.owner not in (None, NOBODY, SERVER):
            self._reset()  # The PC was back first.
        elif self._standing and running:
            self._ready_since = None
            self._remember_run()
        elif self._standing:
            self._hand_back(now)

    def _watch(self, now: float) -> None:
        opc = self._station.project["opc"]
        nobody = self._watched_owner() == NOBODY
        # A client app that does not take part in this agreement could be running unseen.
        if not nobody or self._client_control != control_digest(self._settings, opc):
            self._nobody_since = None
        elif self._nobody_since is None:
            self._nobody_since = now
        elif now - self._nobody_since >= GRACE_SECONDS:
            self._claiming = True

    def _begin(self) -> None:
        station = self._station
        self._standing, self._nobody_since, self._ready_since = True, None, None
        station.journal.log(
            "Server", "Server took control", f"{station.sequence_host} no longer reaches the PLC"
        )
        self.offer = self._interrupted(self.lease.found_step)
        if not self.offer:
            return
        name, step = self.offer["name"], self.offer["step"]
        station.journal.log("Server", "Sequence interrupted", f"{name} · step {step}")
        if self.offer["auto"]:
            self.resume(self._run["by"], self._run["role"], "by itself")

    def _interrupted(self, step: int) -> dict[str, Any] | None:
        """What to offer for the step the PLC still holds, or None when nothing was cut short."""
        run, program = self._run, self._station.project["program"]
        recent = time.monotonic() - self._run_at < RECENT_SECONDS
        if step <= 0:
            return None
        # The PLC still holds a step, so this report is of an earlier run, or the PC died as it ended.
        ended = run.get("status") in ("stopped", "completed")
        if ended:
            self._run = {**run, "repeats": {}, "elapsed": 0, "executed": 0}
        same = run.get("program") == program_digest(program) and step <= len(program["steps"])
        repeats = any(item["kind"] == "repeat" for item in program["steps"])
        note = ""
        if not same:
            note = "The sequence was changed since, so it can only be started from the beginning."
        elif repeats:
            note = "It repeats steps. The number of repeats already done may be off by one or more."
        elif ended:
            note = "The PC last reported that the sequence had ended. Check the machine first."
        elif self._settings["resume"] == "auto" and not recent:  # type: ignore[index]
            note = (
                "The PC was out of contact before it stopped, so the server does not go on alone."
            )
        return {
            "name": program["name"],
            "step": step,
            "possible": same,
            "note": note,
            "auto": bool(
                self._settings["resume"] == "auto"  # type: ignore[index]
                and same
                and recent
                and not ended
                and not repeats
                and run.get("by")
                and run.get("role")
            ),
        }

    def resume(self, actor: str, role: str, how: str) -> None:
        """Continue the interrupted sequence at the start of its step."""
        station, offer = self._station, self.offer
        if not self.holding or offer is None:
            raise InputError("No interrupted sequence to continue")
        if not offer["possible"]:
            raise InputError(offer["note"])
        if self._run.get("program") != program_digest(station.project["program"]):
            raise InputError("The sequence was changed since. Give this run up and start again.")
        station.resume_run(actor, role, offer["step"], self._run)
        self.offer = None
        self._remember_run()
        station.journal.log(
            actor, "Continued sequence", f"{offer['name']} · from step {offer['step']} · {how}"
        )

    def dismiss(self, actor: str) -> None:
        if self.offer is None:
            raise InputError("No interrupted sequence")
        name, step = self.offer["name"], self.offer["step"]
        self.offer = None
        self._station.journal.log(actor, "Gave up interrupted sequence", f"{name} · step {step}")

    def _remember_run(self) -> None:
        self._run, self._run_at = self._station.run_record(), time.monotonic()

    def _lose(self) -> None:
        station = self._station
        self._standing, self.offer = False, None
        station.runner.fail("The PLC no longer confirms that this server is in control")
        station.journal.log("Server", "Server lost control", "The PLC did not confirm it in time")

    def _hand_back(self, now: float) -> None:
        if self.offer or now >= self._ready_until:
            self._ready_since = None
        elif self._ready_since is None:
            self._ready_since = now
        elif self.client_ready and self._settings["handBack"] == "auto":  # type: ignore[index]
            self._let_go("Server")

    def give_back(self, actor: str) -> None:
        """An operator agreed that the client PC takes over again."""
        if not self.client_ready:
            raise InputError("The client PC is not ready to take control back")
        self._let_go(actor)

    def _let_go(self, actor: str) -> None:
        station = self._station
        self._reset()
        station.journal.log(actor, "Server handed back control", station.sequence_host)

    def _reset(self) -> None:
        self._claiming = self._standing = False
        self._nobody_since = self._ready_since = self.offer = None
        self.lease.drop()

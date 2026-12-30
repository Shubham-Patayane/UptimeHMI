import asyncio
import uuid
from collections.abc import Awaitable, Callable, Coroutine
from typing import Any

from station.core.wire import InputError, display, is_finite, type_of
from station.opc import OpcLink, WriteFailed
from station.sequences.program import LIMITS, Mappings, parse_program, plc_tags

# A write either completes at once (simulator) or returns an awaitable (PLC). The runner stays on
# a pending PLC write and only moves on after it succeeded, so a failed write can never be skipped.
Write = Callable[[str, Any], Awaitable[Any] | None]
Log = Callable[[str, str], None]


def _holds(condition: dict[str, Any], values: dict[str, Any]) -> bool:
    tag, op, expected = condition["tag"], condition["op"], condition["value"]
    actual = values.get(tag)
    if type_of(actual) != type_of(expected) or (
        type_of(actual) == "number" and not is_finite(actual)
    ):
        raise InputError(f"No valid reading for {tag}")
    match op:
        case "==":
            return actual == expected
        case "!=":
            return actual != expected
        case ">=":
            return actual >= expected
        case "<=":
            return actual <= expected
        case ">":
            return actual > expected
        case _:
            return actual < expected


def _initial() -> dict[str, Any]:
    return {
        "status": "idle",
        "message": "Ready to run",
        "step": 0,
        "elapsed": 0,
        "stepElapsed": 0,
        "executed": 0,
    }


def _observe(task: asyncio.Future[Any]) -> None:
    if not task.cancelled():
        task.exception()


class Runner:
    def __init__(self) -> None:
        self.state = _initial()
        self.run_id = ""
        self.plc: set[str] = set()
        self._steps: list[dict[str, Any]] = []
        self._repeats: dict[int, int] = {}
        self._writing: asyncio.Future[Any] | None = None

    @property
    def running(self) -> bool:
        return self.state["status"] == "running"

    def start(self, program: Any, mappings: Mappings = (), simulator: bool = True) -> None:
        if self.running:
            raise InputError("Sequence already running")
        parsed = parse_program(program, mappings, simulator)
        self._steps = parsed["steps"]
        self.plc = plc_tags(parsed, mappings)
        self._repeats.clear()
        self._writing = None
        self.run_id = uuid.uuid4().hex
        self.state = {**_initial(), "status": "running", "message": "Running step 1", "step": 1}

    @property
    def repeats(self) -> dict[int, int]:
        """Repeats already done, by step number."""
        return dict(self._repeats)

    def resume(
        self,
        program: Any,
        mappings: Mappings,
        step: int,
        repeats: dict[int, int],
        elapsed: float,
        executed: int,
    ) -> None:
        """Go on with a run another machine began, at the start of `step`."""
        self.start(program, mappings, simulator=False)
        if not 1 <= step <= len(self._steps):
            self.stop()
            raise InputError("The sequence has no such step")
        self._repeats = {key: value for key, value in repeats.items() if key <= len(self._steps)}
        self.state = {
            **self.state,
            "message": f"Continuing at step {step}",
            "step": step,
            "elapsed": elapsed,
            "executed": executed,
        }

    def stop(self) -> None:
        if self.running:
            self.state = {
                **self.state,
                "status": "stopped",
                "message": f"Stopped at step {self.state['step']}",
            }

    def fail(self, reason: str) -> None:
        if self.running:
            self.state = {
                **self.state,
                "status": "failed",
                "message": f"Step {self.state['step']}: {reason}",
            }

    def _advance(self, following: int) -> None:
        self.state["executed"] += 1
        if following > len(self._steps):
            self.state["status"] = "completed"
            self.state["message"] = "Sequence completed"
            return
        self.state["step"] = following
        self.state["stepElapsed"] = 0
        self.state["message"] = f"Running step {following}"

    def _check_limits(self) -> None:
        if (
            self.state["executed"] >= LIMITS["executions"]
            or self.state["elapsed"] >= LIMITS["duration"]
        ):
            self.state["status"] = "failed"
            self.state["message"] = (
                f"Execution limit reached ({LIMITS['executions']} steps)"
                if self.state["executed"] >= LIMITS["executions"]
                else f"Time limit reached ({LIMITS['duration']}s)"
            )

    def tick(self, values: dict[str, Any], write: Write) -> None:
        """Advance at most one instruction per station tick, including backward jumps."""
        if not self.running:
            return
        step = self.state["step"]
        current = self._steps[step - 1]
        self.state = {
            **self.state,
            "elapsed": self.state["elapsed"] + 0.5,
            "stepElapsed": self.state["stepElapsed"] + 0.5,
        }
        if self._writing is not None:
            if self._writing.done():
                pending, self._writing = self._writing, None
                error = (
                    pending.exception()
                    if not pending.cancelled()
                    else InputError("Write cancelled")
                )
                if error is not None:
                    self.fail(str(error) or "PLC write failed")
                    return
                self._advance(step + 1)
            if self.running:
                self._check_limits()
            return
        following = step + 1
        waiting = False
        try:
            match current["kind"]:
                case "write":
                    pending = write(current["tag"], current["value"])
                    if pending is not None:
                        self._writing = asyncio.ensure_future(pending)
                        self._writing.add_done_callback(_observe)
                        waiting = True
                case "wait":
                    waiting = self.state["stepElapsed"] < current["seconds"]
                case "until":
                    waiting = not _holds(current, values)
                    if waiting and self.state["stepElapsed"] >= current["timeout"]:
                        raise InputError(f"Timed out after {current['timeout']}s")
                case "jump":
                    if _holds(current, values):
                        following = current["to"]
                case "repeat":
                    done = self._repeats.get(step, 0)
                    if done < current["times"]:
                        self._repeats[step] = done + 1
                        following = current["to"]
                    else:
                        self._repeats.pop(step, None)
        except Exception as error:
            self.state["status"] = "failed"
            self.state["message"] = f"Step {step}: {str(error) or 'Execution failed'}"
            return

        if not waiting:
            self._advance(following)
            if not self.running:
                return
        self._check_limits()


def plc_readings(opc: OpcLink, mappings: Mappings) -> dict[str, Any]:
    """Current PLC readings of the mapped tags, without faulted or stale values."""
    status = opc.status
    if status["state"] != "online":
        return {}
    readings = opc.values
    return {
        tag["id"]: readings[tag["id"]]
        for tag in mappings
        if tag["id"] not in status["faults"] and tag["id"] in readings
    }


def plc_link_problem(opc: Any, runner: Runner, tags: set[str] | None = None) -> str | None:
    """Why a running sequence that uses PLC tags must stop now, or None. `tags` are the ones this
    connection serves; without them it serves all."""
    used = runner.plc if tags is None else runner.plc & tags
    if not runner.running or not used:
        return None
    status = opc.status
    if status["state"] != "online":
        return f"PLC disconnected ({status['message']})"
    faulted = sorted(used & set(status["faults"]))
    return f"No valid PLC reading for {faulted[0]}" if faulted else None


def sequence_plc_write(
    opc: OpcLink,
    mapping: dict[str, Any],
    value: Any,
    sequence: str,
    log: Log,
    origin: str = "Sequence",
) -> Coroutine[Any, Any, Any]:
    """A sequence step's PLC write, under the same rules as a panel write (writable, connected, valid
    reading, type and range, node DataType). Every attempt leaves one journal entry through `log`:
    rejected, failed or written. Raises InputError before sending; the coroutine raises on failure.
    """
    subject = f"{mapping['label']} ({mapping['id']} · {mapping['node']})"
    detail = f"{origin} {sequence} · {subject} → {display(value)}"

    def reject(reason: str) -> InputError:
        log("PLC write rejected", f"{detail} · {reason}")
        return InputError(reason)

    status = opc.status
    if not mapping["writable"]:
        raise reject(f"{mapping['label']} is read-only")
    if status["state"] != "online":
        raise reject("PLC not connected. Writes are never queued.")
    if mapping["id"] in status["faults"] or mapping["id"] not in opc.values:
        raise reject(f"No valid PLC reading for {mapping['label']}")
    if type_of(value) != mapping["type"] or (mapping["type"] == "number" and not is_finite(value)):
        raise reject(f"Expected {mapping['type']} for {mapping['label']}")
    if mapping["type"] == "number" and not mapping["min"] <= value <= mapping["max"]:
        raise reject(
            f"{mapping['label']} must be between {display(mapping['min'])} and {display(mapping['max'])}"
        )

    async def send() -> Any:
        try:
            actual = await opc.write(mapping["id"], value)
        except WriteFailed as error:
            log(f"PLC write failed: {error}", detail)
            raise InputError(f"PLC write failed: {error}") from None
        except InputError as error:
            log("PLC write rejected", f"{detail} · {error}")
            raise
        log(
            "PLC write",
            f"{detail} · {'read-back pending' if actual is None else f'PLC reads {display(actual)}'}",
        )
        return actual

    return send()

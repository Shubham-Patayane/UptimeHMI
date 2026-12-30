"""Runs event scripts.

Scripts run on the station's event loop, one asyncio task per firing, so the tick never waits
on them. A script runs at most once at a time: a firing while its previous run is still active
is skipped and reported in its status, never queued. Writes go through the station's
`script_write`, which applies the same rules and audit trail as sequence writes.
"""

import asyncio
import contextlib
import time
from collections.abc import Awaitable, Callable
from datetime import datetime, timedelta
from typing import Any

from station.automation.checks import plain_number
from station.core import wire
from station.core.expressions import evaluate_parsed, parse_expression
from station.core.wire import InputError, dumps, is_finite

# (script name, tag ID, value or None when the expression is unavailable) -> pending PLC write or None.
ScriptWrite = Callable[[str, str, Any], Awaitable[Any] | None]


Log = Callable[[str, str, str], None]


def next_daily(now: datetime, at: str) -> datetime:
    """The first `at` (HH:MM, local time) strictly after `now`."""
    hour, minute = (int(part) for part in at.split(":"))
    candidate = now.replace(hour=hour, minute=minute, second=0, microsecond=0)
    if candidate <= now:
        candidate = datetime.combine(now.date() + timedelta(days=1), candidate.timetz())
    return candidate


def _idle(script_id: str) -> dict[str, Any]:
    return {
        "id": script_id,
        "running": False,
        "runs": 0,
        "lastRun": None,
        "result": None,
        "message": "",
        "nextRun": None,
    }


def _evaluate(src: str, values: dict[str, Any]) -> Any:
    return evaluate_parsed(parse_expression(src), values)


class ScriptEngine:
    """Fires enabled scripts from the station tick and runs each firing as its own asyncio task."""

    def __init__(
        self,
        write: ScriptWrite,
        log: Log,
        values: Callable[[], dict[str, Any]],
        *,
        clock: Callable[[], float] = time.monotonic,
        wall: Callable[[], datetime] = datetime.now,
        sleep: Callable[[float], Awaitable[Any]] = asyncio.sleep,
    ) -> None:
        self._write = write
        self._log = log
        self._values = values
        self._clock = clock
        self._wall = wall
        self._sleep = sleep
        self._states: dict[str, dict[str, Any]] = {}

    def _state(self, script: dict[str, Any]) -> dict[str, Any]:
        """A changed definition (including its enable flag) cancels its run and restarts its trigger."""
        key = dumps(script)
        state = self._states.get(script["id"])
        if state is None:
            state = self._states[script["id"]] = {
                "key": key,
                "last": None,
                "next": None,
                "task": None,
                "status": _idle(script["id"]),
            }
        elif state["key"] != key:
            self._cancel(state)
            state.update(key=key, last=None, next=None)
        return state

    @staticmethod
    def _cancel(state: dict[str, Any]) -> None:
        task, state["task"] = state["task"], None
        if task is not None and not task.done():
            task.cancel()

    def tick(self, scripts: list[dict[str, Any]], values: dict[str, Any]) -> None:
        for script in scripts:
            state = self._state(script)
            if script["enabled"] and self._triggered(script, state, values):
                self._fire(script, state, values)
        for gone in set(self._states) - {script["id"] for script in scripts}:
            self._cancel(self._states.pop(gone))

    def rest(self) -> None:
        """Another machine runs the scripts. Triggers start afresh afterwards, so nothing that happened
        meanwhile fires here as well."""
        for state in self._states.values():
            self._cancel(state)
            state.update(last=None, next=None)

    def _triggered(
        self, script: dict[str, Any], state: dict[str, Any], values: dict[str, Any]
    ) -> bool:
        trigger = script["trigger"]
        match trigger["kind"]:
            case "change":
                current = values.get(trigger["tag"])
                current = current if isinstance(current, bool) or is_finite(current) else None
                previous, state["last"] = state["last"], current
                return (
                    previous is not None
                    and current is not None
                    and not wire.same(previous, current)
                )
            case "rising" | "falling":
                current = _evaluate(trigger["expression"], values)
                current = current if isinstance(current, bool) else None
                previous, state["last"] = state["last"], current
                edge = (False, True) if trigger["kind"] == "rising" else (True, False)
                return (previous, current) == edge
            case "interval":
                now = self._clock()
                if state["next"] is None:
                    state["next"] = now + trigger["seconds"]
                    return False
                if now < state["next"]:
                    return False
                # A stalled loop fires once, then keeps the original cadence.
                state["next"] += trigger["seconds"]
                if state["next"] <= now:
                    state["next"] = now + trigger["seconds"]
                return True
            case _:
                wall = self._wall()
                if state["next"] is None:
                    state["next"] = next_daily(wall, trigger["time"])
                    return False
                if wall < state["next"]:
                    return False
                state["next"] = next_daily(wall, trigger["time"])
                return True

    def _fire(self, script: dict[str, Any], state: dict[str, Any], values: dict[str, Any]) -> None:
        status = state["status"]
        if script["condition"]:
            met = _evaluate(script["condition"], values)
            if met is not True:
                status.update(
                    result="skipped",
                    message="Condition false" if met is False else "Condition unavailable",
                )
                return
        if state["task"] is not None:
            status["message"] = "Skipped a trigger: the previous run is still active"
            return
        self._spawn(script, state, "trigger")

    def _spawn(self, script: dict[str, Any], state: dict[str, Any], reason: str) -> None:
        try:
            loop = asyncio.get_running_loop()
        except RuntimeError:
            state["status"].update(result="failed", message="The station event loop is not running")
            return
        state["task"] = loop.create_task(self._run(script, state, reason))

    def run_now(self, script: dict[str, Any]) -> None:
        """Run the actions once, ignoring trigger and condition. Raises while a run is active."""
        state = self._state(script)
        if state["task"] is not None:
            raise InputError("This script is already running")
        self._spawn(script, state, "manual run")

    async def _run(self, script: dict[str, Any], state: dict[str, Any], reason: str) -> None:
        status = state["status"]
        status.update(
            running=True,
            runs=status["runs"] + 1,
            lastRun=wire.now(),
            result=None,
            message=f"Running · {reason}",
        )
        try:
            await self._actions(script, script["actions"])
        except asyncio.CancelledError:
            status.update(
                result="cancelled", message="Cancelled: the script was changed, disabled or removed"
            )
            raise
        except Exception as error:
            message = str(error) or "Script failed"
            status.update(result="failed", message=message)
            self._log(f"script:{script['name']}", "Script failed", message)
        else:
            status.update(result="ok", message=f"Completed · {reason}")
        finally:
            status["running"] = False
            if state["task"] is asyncio.current_task():
                state["task"] = None

    async def _actions(self, script: dict[str, Any], actions: list[dict[str, Any]]) -> None:
        for action in actions:
            match action["kind"]:
                case "write":
                    value = _evaluate(action["expression"], self._values())
                    if isinstance(value, float):
                        value = plain_number(value)
                    pending = self._write(script["name"], action["tag"], value)
                    if pending is not None:
                        await pending
                case "delay":
                    await self._sleep(action["ms"] / 1000)
                case "log":
                    self._log(f"script:{script['name']}", "Script log", action["message"])
                case _:
                    test = _evaluate(action["expression"], self._values())
                    if not isinstance(test, bool):
                        raise InputError("If condition unavailable")
                    await self._actions(script, action["do"] if test else action["else"])

    def status(self, scripts: list[dict[str, Any]]) -> list[dict[str, Any]]:
        result = []
        for script in scripts:
            state = self._states.get(script["id"])
            if state is None:
                result.append(_idle(script["id"]))
                continue
            upcoming = state["next"] if script["enabled"] else None
            if isinstance(upcoming, datetime):
                upcoming = int(upcoming.timestamp() * 1000)
            elif upcoming is not None:
                upcoming = wire.now() + int((upcoming - self._clock()) * 1000)
            result.append({**state["status"], "nextRun": upcoming})
        return result

    async def close(self) -> None:
        tasks = [state["task"] for state in self._states.values() if state["task"] is not None]
        for state in self._states.values():
            self._cancel(state)
        for task in tasks:
            with contextlib.suppress(BaseException):
                await task

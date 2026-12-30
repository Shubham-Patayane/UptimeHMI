"""How each project ran over the last 24 hours, for the bars in the Control room.

A project's time is a list of spans, oldest first: `{"from", "to", "state", "note"}`. Time in which
nobody looked, such as while the server was off, is a gap between two spans.
"""

import asyncio
import contextlib
import logging
from collections.abc import Callable, Mapping
from pathlib import Path
from typing import Any

from station.core import wire
from station.storage.files import load_json, save_json

log = logging.getLogger("uptime_hmi")

KEPT_MS = 24 * 60 * 60_000
LOOK_SECONDS = 2
# Longer without a look counts as time nobody watched.
GAP_MS = 15_000
SAVE_MS = 60_000
SPAN_LIMIT = 200
STATES = ("ok", "alarm", "lost", "error", "stopped")

type Span = dict[str, Any]


def seen_state(status: dict[str, Any]) -> tuple[str, str] | None:
    """The state of a listed project and what it is about. None while that is not decided yet:
    the project starts, or it is still reaching for a PLC."""
    state = status["state"]
    if state == "starting":
        return None
    if state == "error":
        return "error", ""
    if state != "running":
        return "stopped", ""
    silent = [plc["name"] for plc in status["plcs"] if plc["state"] == "retrying"]
    if silent:
        return "lost", ", ".join(silent)
    if any(plc["state"] == "connecting" for plc in status["plcs"]):
        return None
    alarms = status.get("alarms") or {"count": 0}
    return ("alarm", alarms["label"]) if alarms["count"] else ("ok", "")


def extend(spans: list[Span], seen: tuple[str, str] | None, now: int) -> bool:
    """Add one look at a project to its spans; answers whether a new span began."""
    # The clock of the PC was set back: what now lies in the future did not happen yet.
    spans[:] = [span for span in spans if span["from"] <= now]
    last = spans[-1] if spans else None
    if last:
        last["to"] = min(last["to"], now)
    watched = last is not None and now - last["to"] <= GAP_MS
    if last and watched and (seen is None or seen[0] == last["state"]):
        last["to"] = now
        return False
    if seen is None:
        return False
    if last and watched:
        last["to"] = now
    spans.append({"from": now, "to": now, "state": seen[0], "note": seen[1]})
    return True


def tidy(spans: list[Span], now: int) -> None:
    """Forget what is older than a day, and fold the shortest spans into the one before them when a
    project changes its state all the time. The span that is still going on stays."""
    spans[:] = [span for span in spans if span["to"] > now - KEPT_MS or span is spans[-1]]
    while len(spans) > SPAN_LIMIT:
        at = min(range(1, len(spans) - 1), key=lambda i: spans[i]["to"] - spans[i]["from"])
        spans[at - 1]["to"] = spans.pop(at)["to"]
        if spans[at]["state"] == spans[at - 1]["state"]:
            spans[at - 1]["to"] = spans.pop(at)["to"]


def _is_span(span: Any) -> bool:
    return (
        isinstance(span, dict)
        and wire.is_safe_integer(span.get("from"))
        and wire.is_safe_integer(span.get("to"))
        and span["from"] <= span["to"]
        and span.get("state") in STATES
        and isinstance(span.get("note"), str)
    )


class UptimeLog:
    """Looks at every project every two seconds and keeps the file up to date."""

    def __init__(
        self,
        file: Path,
        look: Callable[[], Mapping[str, dict[str, Any]]],
        clock: Callable[[], int] = wire.now,
    ) -> None:
        self._file = file
        self._look = look
        self._clock = clock
        self._saved_at = clock()
        self._task: asyncio.Task[None] | None = None
        self._spans: dict[str, list[Span]] = {
            project: [span for span in spans if _is_span(span)]
            for project, spans in load_json(file).items()
            if isinstance(spans, list)
        }

    def spans(self, project: str) -> list[Span]:
        return self._spans.get(project, [])

    def observe(self) -> None:
        now = self._clock()
        projects = self._look()
        changed = False
        for project, status in projects.items():
            spans = self._spans.setdefault(project, [])
            changed |= extend(spans, seen_state(status), now)
            tidy(spans, now)
        for gone in self._spans.keys() - projects.keys():
            del self._spans[gone]
            changed = True
        if changed or abs(now - self._saved_at) >= SAVE_MS:
            self.save()

    def forget(self, project: str) -> None:
        """A later project with the same ID starts with an empty bar."""
        if self._spans.pop(project, None) is not None:
            self.save()

    def save(self) -> None:
        self._saved_at = self._clock()
        try:
            save_json(self._file, self._spans)
        except OSError:
            log.exception("Cannot store how the projects ran")

    def start(self) -> None:
        self._task = asyncio.get_running_loop().create_task(self._run())

    async def _run(self) -> None:
        while True:
            try:
                self.observe()
            except Exception:
                log.exception("Cannot note how the projects run")
            await asyncio.sleep(LOOK_SECONDS)

    async def stop(self) -> None:
        if self._task:
            self._task.cancel()
            with contextlib.suppress(asyncio.CancelledError):
                await self._task
            self._task = None
            self.save()

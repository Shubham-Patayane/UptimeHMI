"""Who may write the PLC while a client PC runs a project's sequences: the PLC decides.

The client PC and the server cannot tell a dead partner from a cut network cable. The PLC can,
because both reach it. Four PLC variables carry the agreement:

* `clientBeat`, `serverBeat`: each side writes a changing number while it wants control, 0 to let go.
* `owner`: written by the PLC only. 0 nobody, 1 the server, 2 the client PC. It stays with a side
  while that side's beat changes, and goes to 0 when the beat stood still for 5 seconds.
* `step`: the step the owner is running, 0 when it runs none. It survives the owner, so the other
  side sees that a sequence was interrupted, and where.

A side counts itself in control only for `HOLD_SECONDS` after a beat the PLC answered, which is
shorter than the PLC's own timeout. A PC that hung and wakes up therefore stops by itself before
it could write next to the other side.
"""

import asyncio
import hashlib
import logging
import random
import time
from typing import Any

from station.core.tags import find_tag
from station.core.wire import InputError, dumps

log = logging.getLogger("uptime_hmi")
NOBODY, SERVER, CLIENT = 0, 1, 2
HOLD_SECONDS = 2.5
BEAT_SECONDS = 1.0
# Small enough for a 16-bit PLC integer.
_LAST_BEAT = 30_000
ROLES = ("owner", "clientBeat", "serverBeat", "step")
RESUME = ("ask", "auto")
# Whether the client PC gets control back by itself once it is ready again, or after a person agreed.
HAND_BACK = ("ask", "auto")
_NAMES = {
    "owner": "who is in control",
    "clientBeat": "the client heartbeat",
    "serverBeat": "the server heartbeat",
    "step": "the running step",
}


def parse_takeover(value: Any, mappings: list[dict[str, Any]]) -> dict[str, Any] | None:
    """Validate a project's takeover settings; None when the server does not take over."""
    if value is None:
        return None
    if not isinstance(value, dict):
        raise InputError("Invalid server takeover settings")
    endpoints = set()
    for role in ROLES:
        tag = find_tag(value.get(role), mappings)
        if tag is None or tag["type"] != "number":
            raise InputError(f"Server takeover: choose a numeric OPC UA tag for {_NAMES[role]}")
        if role != "owner" and not tag["writable"]:
            raise InputError(f"Server takeover: {tag['label']} must allow writes from the HMI")
        endpoints.add(tag.get("endpoint"))
    if len({value[role] for role in ROLES}) != len(ROLES):
        raise InputError("Server takeover: choose four different tags")
    if len(endpoints) != 1:
        raise InputError("Server takeover: the four tags must be on the same PLC")
    if value.get("resume") not in RESUME:
        raise InputError("Server takeover: choose what happens to an interrupted sequence")
    # Projects saved before this was a choice ask, too.
    hand_back = value.get("handBack", "ask")
    if hand_back not in HAND_BACK:
        raise InputError("Server takeover: choose how the client PC gets control back")
    return {
        **{role: value[role] for role in ROLES},
        "resume": value["resume"],
        "handBack": hand_back,
    }


def control_tags(takeover: dict[str, Any] | None) -> set[str]:
    """Tags only UptimeHMI itself writes."""
    return {takeover[role] for role in ROLES} if takeover else set()


def control_digest(takeover: dict[str, Any] | None, opc: dict[str, Any] | None) -> str:
    """Identifies the PLC variables in use: both sides must watch the same ones."""
    if not takeover or not opc:
        return ""
    tags = [find_tag(takeover[role], opc["tags"]) or {} for role in ROLES]
    used = [[tag.get("endpoint") or opc["endpoint"], tag.get("node")] for tag in tags]
    return hashlib.sha256(dumps(used).encode()).hexdigest()


def program_digest(program: dict[str, Any]) -> str:
    return hashlib.sha256(dumps(program).encode()).hexdigest()


class Lease:
    """One side's claim on the PLC. `tick` never waits; the exchange runs as its own task."""

    def __init__(self, side: int) -> None:
        self.side = side
        self._beat = random.randrange(1, _LAST_BEAT)
        self._task: asyncio.Task[None] | None = None
        self._next = 0.0
        self._confirmed = float("-inf")
        self._beating = False
        self._step_sent: int | None = None
        # The owner as the PLC last answered this side, None before the first answer.
        self.owner: int | None = None
        # The step the PLC held when this side was given control.
        self.found_step = 0

    @property
    def held(self) -> bool:
        return self.owner == self.side and time.monotonic() - self._confirmed < HOLD_SECONDS

    @property
    def step_cleared(self) -> bool:
        """True once the PLC holds that this side runs nothing."""
        return self._step_sent == 0

    def shows(self, step: int) -> bool:
        """True while this side is in control and the PLC holds that it runs `step`."""
        # An exchange that is still under way could be about to replace the step.
        settled = self._task is None or self._task.done()
        return settled and self.held and self._step_sent == step

    def tick(self, link: Any, tags: dict[str, Any], want: bool, step: int | None) -> None:
        """Keep, claim or let go of control. `step` is written once in control; None leaves it."""
        if self._task and not self._task.done():
            return
        if link.status["state"] != "online":
            return
        now = time.monotonic()
        changed = step is not None and self.held and step != self._step_sent
        if want:
            if now < self._next and not changed:
                return
            self._next = now + BEAT_SECONDS
            self._beating = True
            self._task = asyncio.ensure_future(self._claim(link, tags, step))
        elif self._beating:
            self._task = asyncio.ensure_future(self._let_go(link, tags))

    async def _claim(self, link: Any, tags: dict[str, Any], step: int | None) -> None:
        sent = time.monotonic()
        try:
            self._beat = self._beat % _LAST_BEAT + 1
            await link.write(tags[self._name], self._beat)
            # Read after the beat: a pushed value could still be the one from before a long pause.
            owner = await link.read(tags["owner"])
            if owner is None:
                return
            if owner == self.side and not self.held:
                self.found_step = int(await link.read(tags["step"]) or 0)
                self._step_sent = None
            self.owner, self._confirmed = int(owner), sent
            if self.held and step is not None and step != self._step_sent:
                await link.write(tags["step"], step)
                self._step_sent = step
        except InputError as error:
            log.info("No answer from the PLC about control: %s", error)

    async def _let_go(self, link: Any, tags: dict[str, Any]) -> None:
        self.drop()
        try:
            await link.write(tags[self._name], 0)
            self._beating = False
        except InputError as error:
            log.info("Could not hand back control: %s", error)

    @property
    def _name(self) -> str:
        return "serverBeat" if self.side == SERVER else "clientBeat"

    def drop(self) -> None:
        """No longer in control, from this moment on."""
        self._confirmed = float("-inf")
        self.owner = None

    async def finish(self, link: Any, tags: dict[str, Any]) -> None:
        """Let go for good before closing the PLC session, with nothing left running."""
        if self._task:
            await asyncio.gather(self._task, return_exceptions=True)
        if link.status["state"] != "online" or not self._beating:
            return
        try:
            if self.held:
                await link.write(tags["step"], 0)
        except InputError:
            pass
        await self._let_go(link, tags)

"""OPC UA client: one session per PLC, values by subscription, applied as they arrive.

Each mapping is a monitored item, with an absolute deadband where the mapping sets one. A notification
replaces the latest value and the live reading immediately. A 1 s refresh (faster while a data logger asks)
still heartbeats the session and reads items the server would not monitor. Tags a panel, alarm or historian
currently needs ride a fast subscription; the rest ride a slower one. An item the server refuses with a
deadband is monitored without one; an item it refuses outright is read on every refresh and retried with
backoff; a server that refuses subscriptions is polled with one bulk read per refresh.

One project may open one session per listed PLC. Read even with no open browsers. Never reuse a reading
after a disconnect, a changed binding, a bad status code, a delayed read or a subscription that stopped
publishing. Writes go only to mappings marked writable, only over the live session, and are never queued
for a later session.
"""

import asyncio
import base64
import logging
import os
from pathlib import Path
from typing import Any

from asyncua import Client, ua

from station.core import wire
from station.core.wire import InputError
from station.opc.browse import browse_node
from station.opc.find import find_variables
from station.opc.link_status import merged_status, offline
from station.opc.mapping import source_endpoints, split_source
from station.opc.refresh import refresh
from station.opc.session import approved_endpoints, connection_problem, new_client, open_session
from station.opc.watch import STALE_AFTER, _Watch
from station.opc.write import read_mapping, write_mapping

logging.getLogger("asyncua").setLevel(logging.CRITICAL)

DEFAULT_POLL_MS = 1000
WRITE_TIMEOUT = 3.0


class OpcLink:
    def __init__(
        self, endpoints: list[str] | None = None, root: str | os.PathLike[str] = "data/opc-client"
    ) -> None:
        self.endpoints = endpoints if endpoints is not None else approved_endpoints()
        self._root = Path(root).resolve()
        self._health = offline()
        self._source: dict[str, Any] | None = None
        self._client: Client | None = None
        self._pending: asyncio.Task[None] | None = None
        self._next_read = 0
        self._readings: dict[str, Any] = {}
        self._quality: dict[str, Any] = {}
        # Node DataTypes of the current session, read once per node before its first write.
        self._types: dict[str, ua.VariantType] = {}
        # The subscription of the current session and the source it watches; `_latest` holds its newest values.
        self._watch: _Watch | None = None
        self._slow: _Watch | None = None
        self._watching: dict[str, Any] | None = None
        self._latest: dict[str, ua.DataValue] = {}
        self._polling = False
        self._reopen = False
        self._browsing = False
        self._poll_ms = DEFAULT_POLL_MS
        self.write_timeout = WRITE_TIMEOUT
        # None means every mapped tag is fast (the original single-subscription behaviour).
        self._fast: frozenset[str] | None = None
        # Extra PLC sessions for a multi-endpoint project. Empty for the usual one-endpoint source.
        self._others: list[OpcLink] = []
        self._full: dict[str, Any] | None = None
        # Sessions of PLCs the project no longer uses, until they are closed.
        self._leaving: list[OpcLink] = []
        # PLC certificates the server trusts for this project, on a client PC that connects for it.
        self.vouched: frozenset[bytes] = frozenset()

    def vouch(self, certificates: list[str]) -> None:
        self.vouched = frozenset(base64.b64decode(item) for item in certificates)
        for child in self._others:
            child.vouched = self.vouched

    @property
    def poll_ms(self) -> int:
        return self._poll_ms

    @poll_ms.setter
    def poll_ms(self, value: int) -> None:
        self._poll_ms = value
        for child in self._others:
            child.poll_ms = value

    @property
    def mode(self) -> str:
        if self._polling or any(child.mode == "polling" for child in self._others):
            return "polling"
        return "subscription"

    @property
    def own_status(self) -> dict[str, Any]:
        """The status of this session alone, without the project's other PLCs."""
        last = self._health["lastRead"]
        if last is not None and wire.now() - last > STALE_AFTER:
            return {**offline(), "state": "retrying", "message": "Read overdue"}
        return self._health

    @property
    def _sessions(self) -> list[OpcLink]:
        """This session and those of the project's other PLCs."""
        return [self, *self._others]

    @property
    def _own_tags(self) -> set[str]:
        return {tag["id"] for tag in self._source["tags"]} if self._source else set()

    @property
    def status(self) -> dict[str, Any]:
        """Online while any PLC answers; `plcs` tells them apart when there are several."""
        if not self._others or self._source is None:
            return self.own_status
        return merged_status(
            [
                (link._source["endpoint"], link.own_status, link._own_tags)
                for link in self._sessions
                if link._source
            ],
            self._full,
        )

    @property
    def values(self) -> dict[str, Any]:
        """The readings of every PLC that answers."""
        readings: dict[str, Any] = {}
        for link in self._sessions:
            if link.own_status["state"] == "online":
                readings.update(link._readings)
        return readings

    @property
    def quality(self) -> dict[str, Any]:
        """A mark for every tag; those of a PLC that does not answer say why."""
        marks: dict[str, Any] = {}
        statuses = [(link, link.own_status) for link in self._sessions]
        if all(status["state"] != "online" for _, status in statuses):
            return marks
        for link, status in statuses:
            if status["state"] == "online":
                marks.update(link._quality)
                continue
            missing = {
                "status": status["message"],
                "sourceAt": None,
                "good": False,
                "stale": status["state"] == "retrying",
            }
            marks.update({tag: dict(missing) for tag in link._own_tags})
        return marks

    @property
    def reads(self) -> list[tuple[int, set[str]]]:
        """For each PLC that answers: when it was last read, and the IDs of its tags."""
        statuses = [(link, link.own_status) for link in self._sessions]
        return [
            (status["lastRead"], link._own_tags)
            for link, status in statuses
            if status["state"] == "online" and status["lastRead"] is not None
        ]

    def session(self, endpoint: str | None = None) -> OpcLink:
        """The session with one of the project's PLCs; the primary one by default."""
        if not endpoint:
            return self
        for link in self._sessions:
            if link._source and link._source["endpoint"] == endpoint:
                return link
        raise InputError("Connect to this PLC first")

    def prefer(self, tags: frozenset[str] | None) -> None:
        """Watch `tags` on the fast subscription. None keeps every mapped tag fast."""
        if self._fast == tags:
            for child in self._others:
                child.prefer(tags)
            return
        self._fast = tags
        if self._health["state"] == "online":
            self._watching = None
            self._next_read = 0
        for child in self._others:
            child.prefer(tags)

    def connect(self, source: dict[str, Any]) -> None:
        groups = split_source(source)
        if any(group["endpoint"] not in self.endpoints for group in groups):
            raise InputError("Endpoint not approved on this station")
        if self._source or self._pending or self._others:
            raise InputError("Already active or still disconnecting")
        self._full = source
        self._source = groups[0]
        self._next_read = 0
        self._health = {**offline(), "state": "connecting", "message": "Opening session…"}
        for group in groups[1:]:
            self._add(group)
        self.tick()

    def _add(self, group: dict[str, Any]) -> None:
        """Open a session with one more PLC of the project."""
        child = OpcLink(self.endpoints, self._root)
        child.poll_ms = self.poll_ms
        child.write_timeout = self.write_timeout
        child._fast = self._fast
        child.vouched = self.vouched
        child.connect(group)
        self._others.append(child)

    def _let_go(self, child: OpcLink) -> None:
        """Close the session of a PLC the project no longer uses."""
        child.stop()
        self._leaving = [link for link in self._leaving if link._pending] + [child]

    def update(self, source: dict[str, Any]) -> None:
        """Follow changed settings. Another primary PLC ends the connection; other PLCs come and go
        without disturbing the rest."""
        held = self._full or self._source
        if not held or wire.dumps(source) == wire.dumps(held):
            return
        own, *extras = split_source(source)
        if own["endpoint"] != held["endpoint"] or any(
            group["endpoint"] not in self.endpoints
            for group in extras
            if group["endpoint"] not in source_endpoints(held)
        ):
            self.stop()
            return
        self._full = source
        wanted = {group["endpoint"]: group for group in extras}
        for child in list(self._others):
            group = wanted.pop(child._source["endpoint"], None) if child._source else None
            if group:
                child.update(group)
            else:
                self._others.remove(child)
                self._let_go(child)
        for group in wanted.values():
            self._add(group)
        if self._source is None or wire.dumps(own) != wire.dumps(self._source):
            self._follow_tags(own)

    def _follow_tags(self, own: dict[str, Any]) -> None:
        """Read the changed tags of this session's PLC."""
        self._source = own
        self._readings = {}
        self._quality = {}
        self._types = {}
        if self._health["state"] == "online":
            self._health = {**offline(), "state": "connecting", "message": "Reading updated tags…"}
            self._next_read = 0

    def stop(self) -> None:
        """Forget the source immediately; the session closes in the background."""
        self._source = None
        self._full = None
        self._readings = {}
        self._quality = {}
        self._health = offline()
        extras, self._others = self._others, []
        for child in extras:
            self._let_go(child)
        self._drain()

    async def shut_down(self) -> None:
        self.stop()
        while self._pending:
            await asyncio.gather(asyncio.shield(self._pending), return_exceptions=True)
        leaving, self._leaving = self._leaving, []
        for child in leaving:
            await child.shut_down()

    def _follow(self, task: asyncio.Task[None]) -> None:
        self._pending = task

        def done(finished: asyncio.Task[None]) -> None:
            if self._pending is finished:
                self._pending = None

        task.add_done_callback(done)

    def _drain(self) -> None:
        current = self._pending
        if current is None and self._client is None:
            return

        async def release_after_poll() -> None:
            if current:
                await asyncio.gather(current, return_exceptions=True)
            await self._release()

        self._follow(asyncio.get_running_loop().create_task(release_after_poll()))

    async def _release(self) -> None:
        client, self._client = self._client, None
        self._types = {}
        self._watch, self._slow, self._watching, self._latest, self._polling = (
            None,
            None,
            None,
            {},
            False,
        )
        if client is None:
            return
        try:
            await asyncio.wait_for(client.disconnect(), 5)
        except Exception:
            client.disconnect_socket()

    def _retry(self, error: BaseException, source: dict[str, Any]) -> None:
        self._readings = {}
        self._quality = {}
        message, wait = connection_problem(error, source["endpoint"], self._root)
        self._health = {**offline(), "state": "retrying", "message": message}
        self._next_read = 0 if self._reopen else wire.now() + wait

    def retry(self, reopen: bool = False) -> None:
        """Try again now, after a certificate or a sign-in changed. `reopen` also replaces a session
        that works."""
        for child in self._others:
            child.retry(reopen)
        if self._source and (reopen or self._health["state"] != "online"):
            self._reopen = True
            self._next_read = 0
            self._health = {**offline(), "state": "connecting", "message": "Opening session…"}

    def tick(self) -> None:
        for child in self._others:
            child.tick()
        if not self._source or self._pending or wire.now() < self._next_read:
            return
        now = wire.now()
        # Keep the cadence when on time, so tick jitter does not stretch every interval.
        base = self._next_read if now - self._next_read < self.poll_ms else now
        self._next_read = base + self.poll_ms
        self._follow(asyncio.get_running_loop().create_task(refresh(self)))

    async def _open(self, endpoint: str) -> Client:
        # Held before it connects, so a stop while it connects closes it too.
        client = self._client = new_client(endpoint)
        await open_session(client, endpoint, self._root, lambda: self.vouched)
        return client

    async def write(self, tag_id: str, value: Any) -> Any:
        """Write one writable mapping over the live session and return the PLC's read-back value
        (None when the read-back is unavailable; the next poll then shows the actual value).

        Raises InputError when the write is refused before sending, WriteFailed when the PLC
        rejects it, the session drops or no reply arrives within `write_timeout` seconds."""
        return await write_mapping(self, tag_id, value)

    async def read(self, tag_id: str) -> Any:
        """The PLC's value of one mapping right now, or None. Values normally arrive by subscription."""
        return await read_mapping(self, tag_id)

    async def browse(self, node: Any, endpoint: str | None = None) -> dict[str, Any]:
        return await browse_node(self.session(endpoint), node)

    async def find(self, node: Any, endpoint: str | None = None) -> dict[str, Any]:
        return await find_variables(self.session(endpoint), node)

"""One Modbus device: read in a steady rhythm, written on request."""

from __future__ import annotations

import asyncio
import time
from typing import Any

from station.core import wire
from station.core.wire import InputError
from station.opc.link_status import offline
from station.opc.modbus import (
    BITS,
    _size,
    decode,
    plan,
)
from station.opc.modbus_connection import Connection, Connections, Refused, Unreachable
from station.opc.write import WriteFailed

RETRY_SECONDS = 5.0


async def poll(connection: Connection, source: dict[str, Any]) -> tuple[dict, dict[str, str]]:
    """Read all tags: the values, and why a tag has none. Raises Unreachable without a connection."""
    readings: dict[str, Any] = {}
    faults: dict[str, str] = {}
    waiting = plan(source["tags"])
    while waiting:
        table, first, count, tags = waiting.pop(0)
        try:
            data = await connection.read(source["unit"], table, first, count)
        except Refused as error:
            if len(tags) == 1:
                faults[tags[0]["id"]] = str(error)
            else:
                # One bad address must not hide its neighbours: ask for each tag by itself.
                waiting[:0] = [request for tag in tags for request in plan([tag])]
            continue
        for tag in tags:
            start = tag["address"] - first
            held = data[start : start + _size(tag)]
            value = bool(held[0]) if table in BITS else decode(tag, held, source["wordOrder"])
            if value is None:
                faults[tag["id"]] = "Not a valid number. Check the number format"
            else:
                readings[tag["id"]] = value
    return readings, faults


class DeviceLink:
    """Keeps the tags of one device up to date. `tick` never waits. Units behind one gateway share the
    connection, which `connections` hands out."""

    def __init__(self, connections: Connections) -> None:
        self._connections = connections
        self._source: dict[str, Any] | None = None
        self._connection: Connection | None = None
        self._health = offline()
        self._readings: dict[str, Any] = {}
        self._quality: dict[str, Any] = {}
        self._pending: asyncio.Task[None] | None = None
        self._next = 0.0
        self.poll_ms = 1000

    @property
    def status(self) -> dict[str, Any]:
        return self._health

    @property
    def values(self) -> dict[str, Any]:
        return self._readings if self._health["state"] == "online" else {}

    @property
    def quality(self) -> dict[str, Any]:
        return self._quality if self._health["state"] == "online" else {}

    def open(self, source: dict[str, Any]) -> None:
        self._source = source
        self._connection = self._connections.take(source["host"], source["port"])
        self._next = 0.0
        self._readings, self._quality = {}, {}
        self._health = {**offline(), "state": "connecting", "message": "Connecting…"}

    def _hang_up(self) -> None:
        connection, self._connection = self._connection, None
        if connection:
            self._connections.give_back(connection)

    def update(self, source: dict[str, Any]) -> None:
        held = self._source
        if held is None or held is source or held == source:
            return
        if (held["host"], held["port"]) != (source["host"], source["port"]):
            self._hang_up()
            self.open(source)
            return
        # Readings taken under another mapping say nothing about the new one.
        kept = {tag["id"] for tag in source["tags"] if tag in held["tags"]}
        if any(held[key] != source[key] for key in ("unit", "wordOrder")):
            kept = set()
        self._readings = {key: value for key, value in self._readings.items() if key in kept}
        self._quality = {key: value for key, value in self._quality.items() if key in kept}
        self._source = source
        self._next = 0.0

    def stop(self) -> None:
        self._source = None
        self._readings, self._quality = {}, {}
        self._health = offline()
        self._hang_up()

    async def shut_down(self) -> None:
        self.stop()
        if self._pending:
            await asyncio.gather(self._pending, return_exceptions=True)

    def tick(self) -> None:
        if not self._source or self._pending or time.monotonic() < self._next:
            return
        self._next = time.monotonic() + self.poll_ms / 1000
        self._pending = asyncio.get_running_loop().create_task(self._read())
        self._pending.add_done_callback(self._finished)

    def _finished(self, _: asyncio.Task[None]) -> None:
        self._pending = None

    async def _read(self) -> None:
        source, connection = self._source, self._connection
        if source is None or connection is None:
            return
        try:
            readings, faults = await poll(connection, source)
        except Unreachable as error:
            if source is self._source:
                self._fail(str(error))
            return
        if source is not self._source:
            return
        at = wire.now()
        self._readings = readings
        self._quality = {
            tag["id"]: {
                "status": faults.get(tag["id"], "Good"),
                "sourceAt": at,
                "good": tag["id"] in readings,
                "stale": False,
            }
            for tag in source["tags"]
        }
        self._health = {"state": "online", "message": "Connected", "lastRead": at, "faults": faults}

    def _fail(self, message: str) -> None:
        self._readings, self._quality = {}, {}
        self._health = {**offline(), "state": "retrying", "message": message}
        self._next = time.monotonic() + RETRY_SECONDS

    async def write(self, tag_id: str, value: Any) -> Any:
        """Write one tag and return what the device then holds, or None when that cannot be read."""
        source, connection = self._source, self._connection
        tag = next((item for item in (source or {}).get("tags", []) if item["id"] == tag_id), None)
        if source is None or tag is None or not tag["writable"]:
            raise InputError("This Modbus tag is read-only")
        if connection is None or self._health["state"] != "online":
            raise InputError("Modbus is not connected. Writes are never queued.")
        try:
            await connection.write(source["unit"], tag, value, source["wordOrder"])
        except Refused as error:
            raise WriteFailed(str(error)) from None
        except Unreachable as error:
            if source is self._source:
                self._fail(str(error))
            raise WriteFailed(f"{error}. Check the PLC value before retrying.") from None
        try:
            readings, _ = await poll(connection, {**source, "tags": [tag]})
        except Unreachable:
            return None
        if tag_id in readings and source is self._source:
            self._readings = {**self._readings, tag_id: readings[tag_id]}
        return readings.get(tag_id)

"""Modbus TCP connections. Uses only the Python standard library.

Each device of a project is read on its own, so one that is off never hides the others. Connections
stay open; neighbouring addresses are read together.
"""

from __future__ import annotations

import asyncio
import contextlib
from typing import Any

from station.core.wire import InputError
from station.opc.link_status import offline
from station.opc.modbus import (
    parse_modbus,
    split_devices,
)
from station.opc.modbus_connection import Connection, Connections, Refused, Unreachable
from station.opc.modbus_device import DeviceLink, poll


async def probe(raw: Any) -> dict[str, Any]:
    """Try a connection before it is saved. Reads the given tags once, or register 0 without any."""
    parsed = parse_modbus(raw)
    if len(parsed["devices"]) != 1:
        raise InputError("Test one Modbus device at a time")
    source = {**parsed["devices"][0], "tags": parsed["tags"]}
    connection = Connection(source["host"], source["port"])
    try:
        if source["tags"]:
            readings, faults = await poll(connection, source)
            return {"values": readings, "faults": faults}
        with contextlib.suppress(Refused):  # An error answer still proves that a device is there.
            await connection.read(source["unit"], "holding", 0, 1)
        return {"values": {}, "faults": {}}
    except Unreachable as error:
        raise InputError(str(error)) from None
    finally:
        await connection.close()


class ModbusLink:
    """All Modbus devices of a project."""

    def __init__(self) -> None:
        self._links: dict[str, DeviceLink] = {}
        self._names: dict[str, str] = {}
        self._tags: dict[str, str] = {}
        self._connections = Connections()
        self._source: dict[str, Any] | None = None
        self.poll_ms = 1000

    @property
    def status(self) -> dict[str, Any]:
        """Online while any device answers; `devices` tells them apart."""
        devices = {key: link.status for key, link in self._links.items()}
        if not devices:
            return offline()
        parts = list(devices.values())
        online = [part for part in parts if part["state"] == "online"]
        faults = {tag: reason for part in online for tag, reason in part["faults"].items()}
        if online:
            state = "online"
            message = "Connected"
            if len(online) < len(parts):
                message = f"{len(online)} of {len(parts)} devices connected"
        else:
            key, part = next(iter(devices.items()))
            state = part["state"]
            message = part["message"]
            if len(parts) > 1:
                message = f"{self._names[key]}: {message}"
        return {
            "state": state,
            "message": message,
            "lastRead": min((part["lastRead"] for part in online), default=None),
            "faults": faults,
            "devices": devices,
        }

    @property
    def values(self) -> dict[str, Any]:
        return {tag: value for link in self._links.values() for tag, value in link.values.items()}

    @property
    def quality(self) -> dict[str, Any]:
        """A mark for every tag; those of a device that does not answer say why."""
        marks: dict[str, Any] = {}
        for tag, key in self._tags.items():
            status = self._links[key].status
            marks[tag] = {
                "status": status["message"],
                "sourceAt": None,
                "good": False,
                "stale": status["state"] == "retrying",
            }
        for link in self._links.values():
            marks.update(link.quality)
        return marks

    @property
    def parts(self) -> list[tuple[DeviceLink, set[str]]]:
        """Each device with the IDs of its tags."""
        return [
            (link, {tag for tag, held in self._tags.items() if held == key})
            for key, link in self._links.items()
        ]

    def link_for(self, tag_id: str) -> DeviceLink:
        """The device a tag comes from; an idle one when the tag is not in use yet."""
        return self._links.get(self._tags.get(tag_id, "")) or DeviceLink(self._connections)

    def missing(self, tags: set[str]) -> str | None:
        """The name of a device these tags need that does not answer now."""
        for key, link in self._links.items():
            if link.status["state"] != "online" and any(self._tags.get(tag) == key for tag in tags):
                return self._names[key]
        return "Modbus" if any(tag not in self._tags for tag in tags) else None

    def update(self, source: dict[str, Any]) -> None:
        """Follow the project's settings: open new devices, close removed ones."""
        if source is self._source:
            return
        self._source = source
        wanted = {device["id"]: device for device in split_devices(source)}
        for key in [key for key in self._links if key not in wanted]:
            self._links.pop(key).stop()
        for key, device in wanted.items():
            if key in self._links:
                self._links[key].update(device)
                continue
            link = self._links[key] = DeviceLink(self._connections)
            link.poll_ms = self.poll_ms
            link.open(device)
        self._names = {key: device["name"] for key, device in wanted.items()}
        self._tags = {tag["id"]: tag["device"] for tag in source["tags"]}

    def tick(self) -> None:
        for link in self._links.values():
            link.tick()

    def stop(self) -> None:
        for link in self._links.values():
            link.stop()
        self._links, self._names, self._tags, self._source = {}, {}, {}, None

    async def shut_down(self) -> None:
        links = list(self._links.values())
        self.stop()
        await asyncio.gather(*(link.shut_down() for link in links))
        await self._connections.close()

    async def write(self, tag_id: str, value: Any) -> Any:
        return await self.link_for(tag_id).write(tag_id, value)

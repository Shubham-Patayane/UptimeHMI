"""One Modbus TCP connection per device address, shared by the units behind it."""

from __future__ import annotations

import asyncio
import contextlib
import struct
from typing import Any

from station.core.wire import InputError
from station.opc.modbus import (
    _READ,
    REGISTERS,
    encode,
)

REPLY_SECONDS = 3.0


_REFUSALS = {
    1: "The device does not support this function",
    2: "The device has no such address",
    3: "The device refused the value",
    4: "The device reported a failure",
    6: "The device is busy",
    10: "The gateway has no path to this unit",
    11: "The unit behind the gateway did not answer",
}


class Refused(Exception):
    """The device answered with an error. The connection itself works."""


class Unreachable(Exception):
    """No usable answer came back."""


class Connection:
    """One Modbus TCP connection. Requests go one after the other; many devices allow nothing else."""

    def __init__(self, host: str, port: int) -> None:
        self.host, self.port = host, port
        self._lock = asyncio.Lock()
        self._reader: asyncio.StreamReader | None = None
        self._writer: asyncio.StreamWriter | None = None
        self._last = 0

    async def ask(self, unit: int, pdu: bytes) -> bytes:
        async with self._lock:
            try:
                async with asyncio.timeout(REPLY_SECONDS):
                    return await self._exchange(unit, pdu)
            except TimeoutError:
                self._drop()
                raise Unreachable(f"No answer from {self.host}:{self.port}") from None
            except ConnectionRefusedError:
                self._drop()
                raise Unreachable(
                    f"{self.host} refused the connection. Is Modbus TCP switched on at port {self.port}?"
                ) from None
            except (OSError, EOFError, struct.error) as error:
                self._drop()
                raise Unreachable(_reason(error, self.host, self.port)) from None
            except asyncio.CancelledError:
                self._drop()
                raise

    async def _exchange(self, unit: int, pdu: bytes) -> bytes:
        if self._writer is None or self._reader is None:
            self._reader, self._writer = await asyncio.open_connection(self.host, self.port)
        self._last = self._last % 0xFFFF + 1
        self._writer.write(struct.pack(">HHHB", self._last, 0, len(pdu) + 1, unit) + pdu)
        await self._writer.drain()
        number, protocol, length, _ = struct.unpack(">HHHB", await self._reader.readexactly(7))
        if number != self._last or protocol != 0 or not 3 <= length <= 254:
            raise OSError("The answer is not Modbus TCP")
        body = await self._reader.readexactly(length - 1)
        if body[0] == pdu[0] | 0x80:
            raise Refused(_REFUSALS.get(body[1], f"The device answered with error {body[1]}"))
        if body[0] != pdu[0]:
            raise OSError("The answer is not Modbus TCP")
        return body

    def _drop(self) -> None:
        writer, self._reader, self._writer = self._writer, None, None
        if writer:
            writer.close()

    async def close(self) -> None:
        writer = self._writer
        self._drop()
        if writer:
            with contextlib.suppress(OSError):
                await writer.wait_closed()

    async def read(self, unit: int, table: str, first: int, count: int) -> list[int]:
        """Registers as numbers, or bits as 0 and 1."""
        body = await self.ask(unit, struct.pack(">BHH", _READ[table], first, count))
        data = body[2:]
        if table in REGISTERS:
            if len(data) != count * 2:
                raise Unreachable("The answer is not Modbus TCP")
            return list(struct.unpack(f">{count}H", data))
        if len(data) < (count + 7) // 8:
            raise Unreachable("The answer is not Modbus TCP")
        return [data[i // 8] >> (i % 8) & 1 for i in range(count)]

    async def write(self, unit: int, tag: dict[str, Any], value: Any, word_order: str) -> None:
        if tag["table"] == "coil":
            if not isinstance(value, bool):
                raise InputError("Coils take true or false")
            pdu = struct.pack(">BHH", 5, tag["address"], 0xFF00 if value else 0)
        else:
            words = encode(tag, value, word_order)
            if len(words) == 1:
                pdu = struct.pack(">BHH", 6, tag["address"], words[0])
            else:
                head = struct.pack(">BHHB", 16, tag["address"], len(words), 2 * len(words))
                pdu = head + struct.pack(f">{len(words)}H", *words)
        await self.ask(unit, pdu)


class Connections:
    """Open connections by address. Many gateways accept only one, so their units share it."""

    def __init__(self) -> None:
        self._held: dict[tuple[str, int], tuple[Connection, int]] = {}
        self._closing: set[asyncio.Task[None]] = set()

    def take(self, host: str, port: int) -> Connection:
        connection, users = self._held.get((host, port)) or (Connection(host, port), 0)
        self._held[(host, port)] = (connection, users + 1)
        return connection

    def give_back(self, connection: Connection) -> None:
        key = (connection.host, connection.port)
        users = self._held[key][1] - 1
        if users:
            self._held[key] = (connection, users)
            return
        del self._held[key]
        try:
            task = asyncio.get_running_loop().create_task(connection.close())
        except RuntimeError:
            return
        self._closing.add(task)
        task.add_done_callback(self._closing.discard)

    async def close(self) -> None:
        await asyncio.gather(*self._closing, return_exceptions=True)


def _reason(error: BaseException, host: str, port: int) -> str:
    if isinstance(error, EOFError):
        return f"{host}:{port} closed the connection"
    if "not Modbus" in str(error):
        return f"{host}:{port} does not answer with Modbus TCP"
    return f"Cannot reach {host}:{port}"

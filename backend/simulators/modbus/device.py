"""A Modbus TCP device on this PC, with nothing in its registers yet."""

from __future__ import annotations

import asyncio
import contextlib
import struct

SIZE = 100
TICK = 0.5


class ModbusSimulator:
    """A device with 100 holding and input registers, coils and discrete inputs."""

    def __init__(self, port: int = 0, host: str = "127.0.0.1") -> None:
        self.port, self.host = port, host
        self.holdings = [0] * SIZE
        self.inputs = [0] * SIZE
        self.coils = [False] * SIZE
        self.discretes = [False] * SIZE
        self.connections = 0
        self.requests = 0
        self._server: asyncio.AbstractServer | None = None
        self._open: set[asyncio.StreamWriter] = set()

    async def start(self) -> ModbusSimulator:
        self._server = await asyncio.start_server(self._client, self.host, self.port)
        self.port = int(self._server.sockets[0].getsockname()[1])
        return self

    async def stop(self) -> None:
        if self._server:
            self._server.close()
            for writer in list(self._open):
                writer.close()
            await self._server.wait_closed()

    def step(self, seconds: float) -> None:
        """Move the simulated machine on. A plain device has none."""

    async def run(self) -> None:
        await self.start()
        try:
            while True:
                await asyncio.sleep(TICK)
                self.step(TICK)
        finally:
            await self.stop()

    async def _client(self, reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
        self.connections += 1
        self._open.add(writer)
        try:
            while True:
                header = await reader.readexactly(7)
                length = struct.unpack(">H", header[4:6])[0]
                pdu = await reader.readexactly(length - 1)
                self.requests += 1
                reply = self._reply(pdu)
                writer.write(header[:4] + struct.pack(">HB", len(reply) + 1, header[6]) + reply)
                await writer.drain()
        except asyncio.IncompleteReadError, ConnectionError:
            pass
        finally:
            self._open.discard(writer)
            writer.close()
            with contextlib.suppress(ConnectionError):
                await writer.wait_closed()

    def _reply(self, pdu: bytes) -> bytes:
        function = pdu[0]
        if function not in (1, 2, 3, 4, 5, 6, 16):
            return bytes([function | 0x80, 1])
        address, count = struct.unpack(">HH", pdu[1:5])
        last = address if function in (5, 6) else address + count - 1
        if last >= SIZE:
            return bytes([function | 0x80, 2])
        if function in (3, 4):
            held = self.holdings if function == 3 else self.inputs
            words = [value & 0xFFFF for value in held[address : address + count]]
            return bytes([function, 2 * count]) + struct.pack(f">{count}H", *words)
        if function in (1, 2):
            bits = self.coils if function == 1 else self.discretes
            data = bytearray((count + 7) // 8)
            for i in range(count):
                data[i // 8] |= bits[address + i] << (i % 8)
            return bytes([function, len(data)]) + bytes(data)
        if function == 5:
            self.coils[address] = count == 0xFF00
        elif function == 6:
            self.holdings[address] = count
        else:
            self.holdings[address : address + count] = struct.unpack(f">{count}H", pdu[6:])
            return pdu[:5]
        return pdu

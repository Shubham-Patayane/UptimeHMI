"""Server and PLC links used by the client data logger."""

import asyncio
import contextlib
import json
import logging
import secrets
import threading
import time
from collections import deque
from collections.abc import Callable
from typing import Any

import httpx

from station.client.logger.constants import (
    _FASTEST_POLL_MS,
    _PLC_BUFFER,
    _PLC_STEP_SECONDS,
    _RATE_WINDOW_MS,
    SOURCE_SECONDS,
)
from station.client.logger.errors import LinkError, refuse
from station.core import wire
from station.opc import OpcLink
from station.opc.mapping import source_endpoints

log = logging.getLogger("uptime_hmi")


class ServerLink:
    """Requests to the projects server on behalf of one grant. One link per thread."""

    def __init__(self, origin: str, verify: Any, project: str, grant: str) -> None:
        self.origin, self.project = origin, project
        # Like pairing, talk to the server directly: a system proxy must not see the grant.
        self._http = httpx.Client(
            base_url=origin,
            verify=verify,
            timeout=5,
            follow_redirects=False,
            trust_env=False,
            headers={"authorization": f"Bearer {grant}"},
        )

    def _send(self, method: str, path: str, **options: Any) -> httpx.Response:
        try:
            response = self._http.request(method, f"/api/datalog/{self.project}/{path}", **options)
        except httpx.HTTPError:
            raise LinkError("Cannot reach the UptimeHMI server") from None
        refuse(response)
        return response

    def check(self) -> dict[str, Any]:
        return self._send("GET", "check").json()

    def samples(self, since: int, rate: int, epoch: str) -> dict[str, Any]:
        return self._send(
            "GET", "samples", params={"since": since, "rate": rate, "epoch": epoch}
        ).json()

    def presence(self, report: dict[str, Any]) -> None:
        """Tell the server this PC is alive and what it logs, so the server can fill in when it stops."""
        self._send(
            "POST",
            "presence",
            content=json.dumps(report),
            headers={"content-type": "application/json", "origin": self.origin},
        )

    def plan(self, pending: int) -> dict[str, Any]:
        return self._send("GET", "plan", params={"pending": pending}).json()

    def source(self) -> dict[str, Any]:
        return self._send("GET", "source").json()

    def upload(self, chunks: list[dict[str, Any]]) -> int:
        response = self._send(
            "POST",
            "upload",
            content=json.dumps({"chunks": chunks}),
            headers={"content-type": "application/json", "origin": self.origin},
        )
        return int(response.headers.get("x-uptimehmi-ack", "0"))

    def close(self) -> None:
        self._http.close()


type LinkFactory = Callable[[str, str], ServerLink]
type OpcFactory = Callable[[list[str]], OpcLink]


class PlcLink:
    """Live values read from the PLC by this PC, in the shape of the server's samples.

    `source` returns the project's PLC connection and whether the server approved its endpoint; it may
    answer from a cached copy while the server is unreachable. Only mapped OPC UA tags have values.
    """

    def __init__(self, source: Callable[[], dict[str, Any]], opc: OpcFactory, rate: int) -> None:
        self._source, self._opc_factory, self._rate = source, opc, rate
        self.epoch = secrets.token_hex(4)
        self._opc: OpcLink | None = None
        self._problem: LinkError | None = LinkError("Connecting to the PLC…")
        self._updates: deque[dict[str, Any]] = deque(maxlen=_PLC_BUFFER)
        self._reads: deque[int] = deque(maxlen=200)
        self._seq = 0
        # When each PLC was last read, at the last capture.
        self._last_read: tuple[int, ...] | None = None
        self._lock = threading.Lock()
        self._closing = threading.Event()
        self._loop = asyncio.new_event_loop()
        self._thread = threading.Thread(
            target=self._loop.run_forever, name="datalog-plc", daemon=True
        )
        self._thread.start()
        self._done = asyncio.run_coroutine_threadsafe(self._run(), self._loop)

    def samples(self, since: int, rate: int, epoch: str) -> dict[str, Any]:
        """Updates after `since`; a first call (or one from an earlier link) only learns the cursor."""
        self._rate = rate
        if self._problem:
            raise self._problem
        status = self._opc.status if self._opc else {"state": "off", "message": "No PLC session"}
        if status["state"] != "online":
            raise LinkError(f"PLC · {status['message']}")
        with self._lock:
            # The cursor may be 0 here (no read yet when the logger first asked); only the epoch tells.
            updates = (
                [update for update in self._updates if update["seq"] > since]
                if epoch == self.epoch
                else []
            )
            recent = [at for at in self._reads if at > wire.now() - _RATE_WINDOW_MS]
            return {
                "epoch": self.epoch,
                "seq": self._seq,
                "now": wire.now() - 1,
                "updates": updates,
                "sources": {
                    "simulator": 0,
                    "opc": round(len(recent) / (_RATE_WINDOW_MS / 1000), 1),
                    "opcState": status["state"],
                },
            }

    async def _run(self) -> None:
        refresh_at = 0.0
        try:
            while not self._closing.is_set():
                if time.monotonic() >= refresh_at:
                    refresh_at = time.monotonic() + SOURCE_SECONDS
                    await self._refresh()
                if self._opc:
                    self._opc.poll_ms = max(_FASTEST_POLL_MS, 1000 // self._rate)
                    try:
                        self._opc.tick()
                        self._capture(self._opc)
                    except Exception:
                        log.exception("PLC logging read failed")
                await asyncio.sleep(_PLC_STEP_SECONDS)
        finally:
            if self._opc:
                await self._opc.shut_down()

    async def _refresh(self) -> None:
        try:
            found = await asyncio.to_thread(self._source)
        except LinkError as error:
            # Without the server, keep reading with the settings already in use.
            if error.denied or self._opc is None:
                self._drop()
                self._problem = error
            return
        opc = found.get("opc") or {}
        if not opc.get("endpoint"):
            self._drop()
            self._problem = LinkError("The project has no OPC UA connection")
        elif not found.get("approved"):
            self._drop()
            self._problem = LinkError("The server has not approved this OPC UA endpoint")
        else:
            wanted = source_endpoints(opc)
            if self._opc and self._opc.endpoints != wanted:
                self._drop()
            if self._opc is None:
                self._opc = self._opc_factory(wanted)
                self._opc.vouch(found.get("trusted") or [])
                self._opc.connect(opc)
            else:
                self._opc.vouch(found.get("trusted") or [])
                self._opc.update(opc)
            self._problem = None

    def _drop(self) -> None:
        if self._opc:
            self._opc.stop()
            self._opc = None

    def _capture(self, opc: OpcLink) -> None:
        reads = opc.reads
        read_at = tuple(at for at, _ in reads)
        if not read_at or read_at == self._last_read:
            return
        # Several PLCs: the rate is that of the slowest one.
        is_new = self._last_read is None or min(self._last_read) != min(read_at)
        self._last_read = read_at
        values = opc.values
        times = {tag: at for at, tags in reads for tag in tags}
        with self._lock:
            if is_new:
                self._reads.append(min(read_at))
            self._seq += 1
            self._updates.append(
                {
                    "seq": self._seq,
                    "at": wire.now(),
                    "values": values,
                    "sources": {tag: times.get(tag, max(read_at)) for tag in values},
                    "quality": opc.quality,
                }
            )

    def close(self) -> None:
        self._closing.set()
        with contextlib.suppress(Exception):
            self._done.result(10)
        self._loop.call_soon_threadsafe(self._loop.stop)
        self._thread.join(10)

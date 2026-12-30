"""Simulator tick, live panel stream and hub sync for one station."""

import asyncio
import contextlib
import os
from collections.abc import AsyncIterator, Callable
from pathlib import Path
from typing import Any

from fastapi import WebSocket, WebSocketDisconnect
from fastapi.responses import Response, StreamingResponse

from station.core import wire
from station.opc import OpcLink, approved_endpoints
from station.reports import Reports
from station.runtime.panel import Panel, event
from station.runtime.sampler import Sampler
from station.runtime.station import Station
from station.storage.journal import Journal
from station.sync.config import Destination
from station.sync.sender import SyncSender

TICK_SECONDS = 0.5
LIVE_SECONDS = 0.1
SCOPE_LIMIT = 1024
# The trends of a snapshot reach this far back.
SNAPSHOT_MS = 60_000


def scope_of(tags: Any) -> frozenset[str] | None:
    """The tags one stream asks for; None stands for every value."""
    if tags is None:
        return None
    if (
        not isinstance(tags, list)
        or len(tags) > SCOPE_LIMIT
        or not all(isinstance(tag, str) and 0 < len(tag) <= 64 for tag in tags)
    ):
        raise wire.InputError(f"Expected null or up to {SCOPE_LIMIT} tag IDs")
    return frozenset(tags)


class Runtime:
    def __init__(
        self,
        database: str,
        *,
        station_id: str | None = None,
        sync: Destination | None = None,
        opc: OpcLink | None = None,
        on_fault: Callable[[BaseException], None] | None = None,
        widgets: str | Path | None = None,
        reports: str | Path | None = None,
        scheduled_reports: bool = True,
    ) -> None:
        project_root = Path("data") if database == ":memory:" else Path(database).parent
        if opc is None:
            root = "data/opc-client" if database == ":memory:" else project_root / "opc-client"
            opc = OpcLink(approved_endpoints(os.environ.get("UPTIME_HMI_OPC_ENDPOINTS", "")), root)
        # Custom widget plugins live beside the project's database: <project root>/widgets/<id>/manifest.json.
        self.widgets = Path(widgets) if widgets is not None else project_root / "widgets"
        self.station = Station(database, opc, sync.station_id if sync else None)
        self.station_id = station_id
        self.sync = SyncSender(self.station.journal, sync)
        self.panels: set[Panel] = set()
        self.sockets: set[Panel] = set()
        self.closed = False
        self._on_fault = on_fault
        self._task: asyncio.Task[None] | None = None
        self._live: asyncio.Task[None] | None = None
        self._previous_events = ""
        self._socket_events = ""
        self._socket_revision = ""
        self._sample_at = 0
        self._revision = ""
        self.ticked_at = wire.now()
        self.sampler = Sampler(self.station, lambda: self.ticked_at, 1 / TICK_SECONDS)
        # Scheduled reports are kept beside the project's database; an in-memory station schedules none.
        memory = database == ":memory:"
        folder = (
            Path(reports)
            if reports is not None
            else None if memory or not scheduled_reports else project_root / "reports"
        )
        self.reports = Reports(
            database,
            self.journal._db if memory else None,
            lambda: self.station.project,
            folder,
            historian=self.journal.historian,
            flush=self.journal.flush_samples,
        )

    @property
    def journal(self) -> Journal:
        return self.station.journal

    def start(self) -> None:
        self._task = asyncio.get_running_loop().create_task(self._heartbeat())
        self._live = asyncio.get_running_loop().create_task(self._live_loop())
        self.sync.start()
        self.reports.start()

    async def _heartbeat(self) -> None:
        while True:
            await asyncio.sleep(TICK_SECONDS)
            try:
                self.station.tick()
                self.ticked_at = wire.now()
                self._prefer_live_tags()
                self.broadcast()
            except Exception as error:
                if self._on_fault is None:
                    raise
                self._on_fault(error)
                return

    def _events(self) -> str:
        return event(
            "events",
            self._event_lists(),
        )

    async def _live_loop(self) -> None:
        while True:
            await asyncio.sleep(LIVE_SECONDS)
            try:
                self._socket_meta()
                self.broadcast_live()
            except Exception as error:
                if self._on_fault is None:
                    raise
                self._on_fault(error)
                return

    def _prefer_live_tags(self) -> None:
        """Fast-subscribe tags a panel or alarm currently needs; the rest ride the slow subscription."""
        mapped = {tag["id"] for tag in self.station.project["opc"]["tags"]}
        if not mapped:
            self.station.opc.prefer(None)
            return
        watchers = [*self.panels, *self.sockets]
        if any(panel.scope is None for panel in watchers):
            self.station.opc.prefer(None)
            return
        if self.sampler.asking():
            # A 2-10 Hz logger needs every mapped tag on the fast subscription.
            self.station.opc.prefer(None)
            return
        needed = {
            rule["tag"] for rule in self.station.project["alarms"] if rule.get("enabled", True)
        }
        if takeover := self.station.project.get("takeover"):
            needed.add(takeover["owner"])
        needed.update(share["tag"] for share in self.station.project.get("shares") or [])
        for panel in watchers:
            if panel.scope:
                needed.update(panel.scope)
        # The 1 Hz historian is served by the 1 s slow subscription on tags nobody is watching.
        self.station.opc.prefer(frozenset(needed & mapped) if needed else frozenset())

    def broadcast(self) -> None:
        if not self.panels:
            return
        station = self.station
        feed = self._feed()
        events = self._events()
        samples = self.journal.history(self._sample_at + 1, 1)
        frame = (
            (
                ""
                if self._revision == station.config["revision"]
                else event("config", station.config)
            )
            + ("" if events == self._previous_events else events)
            + (event("sample", samples[0]) if samples else "")
        )
        everything = event("feed", feed)
        if samples:
            self._sample_at = samples[0]["at"]
        self._previous_events = events
        self._revision = station.config["revision"]
        self.broadcast_live()
        for panel in list(self.panels):
            if not panel.valid():
                panel.close(event("expired", {}))
                self.panels.discard(panel)
            elif panel.scope is None:
                panel.push(frame + everything)
            else:
                panel.push(frame + panel.scoped_feed(feed, panel.scope))

    def _feed(self) -> dict[str, Any]:
        station = self.station
        return {
            "at": wire.now(),
            "values": station.values,
            "quality": station.quality,
            "opc": station.opc.status,
            **({"modbus": station.modbus.status} if station.project.get("modbus") else {}),
            # A browser panel holds an event stream and a socket at once, and counts as one.
            "clients": max(len(self.panels), len(self.sockets)),
            "run": station.runner.state,
            "plcLock": station.plc_lock,
            **({"scriptsOn": other} if (other := station.scripts_elsewhere) else {}),
            **({"takeover": held} if (held := station.takeover.status()) else {}),
        }

    def snapshot(self) -> dict[str, Any]:
        """What a panel gets when it opens, once and without a stream."""
        return {
            "config": self.station.config,
            "feed": self._feed(),
            "alarms": self.journal.alarms(),
            "history": self.journal.history(wire.now() - SNAPSHOT_MS, SNAPSHOT_MS // 1000),
        }

    def _socket_meta(self) -> None:
        if not self.sockets:
            return
        station = self.station
        events = self._events()
        frames = []
        if self._socket_revision != station.config["revision"]:
            frames.append(wire.dumps({"event": "config", "data": station.config}))
            self._socket_revision = station.config["revision"]
        if events != self._socket_events:
            frames.append(wire.dumps({"event": "events", "data": self._event_lists()}))
            self._socket_events = events
        for frame in frames:
            for panel in list(self.sockets):
                panel.push(frame)

    def _event_lists(self) -> dict[str, Any]:
        """What the Alarms and Activity pages show."""
        return {
            "alarms": self.journal.alarms(),
            "entries": self.journal.entries(),
            "shelves": self.journal.shelves(),
        }

    def broadcast_live(self) -> None:
        if not self.sockets:
            return
        feed = self._feed()
        for panel in list(self.sockets):
            if not panel.valid():
                panel.close(wire.dumps({"event": "expired", "data": {}}))
                self.sockets.discard(panel)
            elif panel.scope is None:
                panel.push(wire.dumps({"event": "feed", "data": feed}))
            else:
                panel.push(
                    wire.dumps({"event": "feed", "data": panel.scoped_body(feed, panel.scope)})
                )

    def stream(self, valid: Callable[[], bool], owner: str = "") -> Response:
        panel = Panel(valid, owner)
        self.panels.add(panel)
        panel.push(
            "retry: 1500\n\n"
            + event("stream", {"id": panel.id})
            + event("config", self.station.config)
            + self._events()
        )
        self.broadcast()

        async def body() -> AsyncIterator[str]:
            try:
                async for frame in panel.frames():
                    yield frame
            finally:
                self.panels.discard(panel)

        return StreamingResponse(
            body(), media_type="text/event-stream", headers={"X-Accel-Buffering": "no"}
        )

    def narrow(self, stream_id: Any, owner: str, tags: Any) -> None:
        """Limit one open stream to `tags`, or None for every value. Only the user who opened it may."""
        panel = next(
            (panel for panel in self.panels if panel.id == stream_id and panel.owner == owner), None
        )
        if panel is None:
            raise wire.InputError("Unknown stream")
        panel.narrow(scope_of(tags))
        self.broadcast()
        self.broadcast_live()

    def narrow_live(self, stream_id: Any, owner: str, tags: Any) -> None:
        panel = next(
            (panel for panel in self.sockets if panel.id == stream_id and panel.owner == owner),
            None,
        )
        if panel is None:
            raise wire.InputError("Unknown stream")
        panel.narrow(scope_of(tags))
        self.broadcast_live()

    async def live(self, socket: WebSocket, valid: Callable[[], bool], owner: str = "") -> None:
        await socket.accept()
        panel = Panel(valid, owner)
        self.sockets.add(panel)
        panel.push(wire.dumps({"event": "stream", "data": {"id": panel.id}}))
        panel.push(wire.dumps({"event": "config", "data": self.station.config}))
        panel.push(wire.dumps({"event": "events", "data": self._event_lists()}))
        self.broadcast_live()

        async def outgoing() -> None:
            async for frame in panel.frames():
                await socket.send_text(frame)

        sender = asyncio.create_task(outgoing())
        try:
            while True:
                raw = await socket.receive_text()
                try:
                    body = wire.loads(raw)
                    if isinstance(body, dict) and body.get("kind") == "scope":
                        self.narrow_live(panel.id, owner, body.get("tags"))
                except wire.InputError:
                    await socket.send_text(wire.dumps({"event": "error", "data": "Invalid scope"}))
        except WebSocketDisconnect:
            pass
        finally:
            panel.close()
            sender.cancel()
            self.sockets.discard(panel)

    def end_streams(self, name: str = "stopped") -> None:
        for panel in self.panels:
            panel.close(event(name, {}))
        self.panels.clear()
        for panel in self.sockets:
            panel.close(wire.dumps({"event": name, "data": {}}))
        self.sockets.clear()

    async def close(self) -> None:
        if self.closed:
            return
        self.closed = True
        if self._task:
            self._task.cancel()
            with contextlib.suppress(BaseException):
                await self._task
        if self._live:
            self._live.cancel()
            with contextlib.suppress(BaseException):
                await self._live
        self.end_streams()
        await self.station.scripts.close()
        await self.sampler.stop()
        await self.sync.stop()
        await self.reports.stop()
        self.journal.close()
        await self.station.opc_driver.shut_down()
        await self.station.modbus.shut_down()

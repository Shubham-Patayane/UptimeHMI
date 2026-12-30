"""One open panel event stream."""

import asyncio
import secrets
from collections import deque
from collections.abc import AsyncIterator, Callable
from typing import Any

from station.core import wire

PANEL_BACKLOG = 256 * 1024


def event(name: str, value: Any) -> str:
    return f"event: {name}\ndata: {wire.dumps(value)}\n\n"


class Panel:
    """One open event stream. A panel that stops reading is disconnected, not buffered forever.

    A panel may declare the tags it shows (`scope`); it then gets only those values, and after a first
    full set only the ones that changed (`delta`, with null for a value that became unavailable)."""

    def __init__(self, valid: Callable[[], bool], owner: str = "") -> None:
        self.valid = valid
        self.id = secrets.token_urlsafe(16)
        self.owner = owner
        self.scope: frozenset[str] | None = None
        self._sent: dict[str, Any] | None = None
        self._sent_quality: dict[str, Any] | None = None
        self._frames: deque[str] = deque()
        self._size = 0
        self._accepting = True
        self._wake = asyncio.Event()

    def push(self, frame: str) -> None:
        if not self._accepting:
            return
        if self._size > PANEL_BACKLOG:
            self._frames.clear()
            self.close()
            return
        self._frames.append(frame)
        self._size += len(frame)
        self._wake.set()

    def narrow(self, scope: frozenset[str] | None) -> None:
        self.scope = scope
        self._sent = None
        self._sent_quality = None

    def scoped_feed(self, feed: dict[str, Any], scope: frozenset[str]) -> str:
        return event("feed", self.scoped_body(feed, scope))

    def scoped_body(self, feed: dict[str, Any], scope: frozenset[str]) -> dict[str, Any]:
        current = {tag: feed["values"][tag] for tag in scope if tag in feed["values"]}
        quality = {tag: feed["quality"][tag] for tag in scope if tag in feed.get("quality", {})}
        sent, self._sent = self._sent, current
        sent_quality, self._sent_quality = getattr(self, "_sent_quality", None), quality
        if sent is None:
            return {**feed, "values": current, "quality": quality}
        changed: dict[str, Any] = {tag: None for tag in sent if tag not in current}
        marks: dict[str, Any] = {tag: None for tag in (sent_quality or {}) if tag not in quality}
        for tag, value in current.items():
            if tag not in sent or not wire.same(sent[tag], value):
                changed[tag] = value
        for tag, mark in quality.items():
            previous = None if sent_quality is None else sent_quality.get(tag)
            if previous != mark:
                marks[tag] = mark
        return {**feed, "values": changed, "quality": marks, "delta": True}

    def close(self, frame: str = "") -> None:
        if frame and self._accepting:
            self._frames.append(frame)
        self._accepting = False
        self._wake.set()

    async def frames(self) -> AsyncIterator[str]:
        while True:
            while self._frames:
                frame = self._frames.popleft()
                self._size -= len(frame)
                yield frame
            if not self._accepting:
                return
            self._wake.clear()
            await self._wake.wait()

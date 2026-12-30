"""Values of tags shared between projects: what this station offers, and what it got from the others."""

import time
from typing import TYPE_CHECKING, Any

from station.core.wire import type_of

if TYPE_CHECKING:
    from station.runtime.station import Station

# The server delivers twice a second; older values are not used, so nothing acts on a stale reading.
FRESH_SECONDS = 3.0


class SharedInbox:
    """The last delivery from the projects server."""

    def __init__(self) -> None:
        self._held: dict[str, dict[str, Any]] = {}
        self._at = float("-inf")

    def receive(self, delivery: dict[str, Any]) -> None:
        self._held = {key: item for key, item in delivery.items() if isinstance(item, dict)}
        self._at = time.monotonic()

    def _fresh(self) -> bool:
        return time.monotonic() - self._at < FRESH_SECONDS

    def values(self, tags: list[dict[str, Any]]) -> dict[str, Any]:
        """Only good values of the right type; every other tag has none."""
        if not self._fresh():
            return {}
        found = {}
        for tag in tags:
            item = self._held.get(tag["id"])
            if item and item.get("good") is True and type_of(item.get("value")) == tag["type"]:
                found[tag["id"]] = item["value"]
        return found

    def quality(self, tags: list[dict[str, Any]]) -> dict[str, Any]:
        fresh, values = self._fresh(), self.values(tags)
        marks = {}
        for tag in tags:
            item = self._held.get(tag["id"]) or {}
            marks[tag["id"]] = {
                "status": str(item.get("status") or "Waiting") if fresh else "Server not reached",
                "sourceAt": item.get("sourceAt"),
                "good": tag["id"] in values,
                "stale": not fresh,
            }
        return marks


def shared_offer(station: Station) -> dict[str, Any]:
    """Every tag this project shares, with its value and how far it can be trusted."""
    shares = station.project.get("shares") or []
    if not shares:
        return {}
    values, quality = station.values, station.quality
    offer = {}
    for share in shares:
        tag = share["tag"]
        mark = quality.get(tag) or {}
        usable = tag in values and mark.get("good", True) and not mark.get("stale")
        offer[tag] = {
            "value": values.get(tag) if usable else None,
            "good": bool(usable),
            "status": "Good" if usable else str(mark.get("status") or "Unavailable"),
            "sourceAt": mark.get("sourceAt"),
        }
    return offer

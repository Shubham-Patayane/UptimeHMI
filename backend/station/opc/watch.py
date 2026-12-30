"""One subscription's notifications. Those of a replaced subscription are ignored."""

import time
from typing import Any

from asyncua import ua
from asyncua.common.subscription import DataChangeNotif, Subscription

from station.opc.pushed import store

STALE_AFTER = 3000
RETRY_START = 1.0
RETRY_CAP = 30.0
_LOST_ITEM = {
    ua.StatusCodes.BadMonitoredItemIdInvalid,
    ua.StatusCodes.BadSubscriptionIdInvalid,
    ua.StatusCodes.BadNoSubscription,
}


class _Watch:
    """One subscription's notifications. Those of a replaced subscription are ignored."""

    def __init__(self, link: Any, handles: dict[int, str]) -> None:
        self.link = link
        self.handles = handles
        self.subscription: Subscription | None = None
        # Mappings the server would not monitor; they are read on every refresh and retried.
        self.polled: list[dict[str, Any]] = []
        self.retry_at: dict[str, float] = {}
        self.retry_wait: dict[str, float] = {}
        self.next_handle = 0
        self.silent_after = STALE_AFTER / 1000
        self.started = time.monotonic()
        self.lost = False

    def mark_polled(self, tag: dict[str, Any]) -> None:
        if all(held["id"] != tag["id"] for held in self.polled):
            self.polled.append(tag)
        self.retry_wait.setdefault(tag["id"], RETRY_START)
        self.retry_at[tag["id"]] = time.monotonic() + self.retry_wait[tag["id"]]

    def backoff(self, tag_id: str) -> None:
        wait = min(RETRY_CAP, self.retry_wait.get(tag_id, RETRY_START) * 2)
        self.retry_wait[tag_id] = wait
        self.retry_at[tag_id] = time.monotonic() + wait

    def monitored(self, tag_id: str) -> None:
        self.polled = [tag for tag in self.polled if tag["id"] != tag_id]
        self.retry_at.pop(tag_id, None)
        self.retry_wait.pop(tag_id, None)

    def datachange_notification(self, _node: Any, _value: Any, data: DataChangeNotif) -> None:
        tag_id = self.handles.get(data.monitored_item.ClientHandle)
        if tag_id is None or (self.link._watch is not self and self.link._slow is not self):
            return
        value = data.monitored_item.Value
        if value.StatusCode.value in _LOST_ITEM:
            tag = next(
                (
                    item
                    for item in (self.link._source or {}).get("tags", [])
                    if item["id"] == tag_id
                ),
                None,
            )
            if tag is not None:
                self.mark_polled(tag)
            return
        store(self.link, tag_id, value)

    def status_change_notification(self, status: ua.StatusChangeNotification) -> None:
        if not status.Status.is_good():
            self.lost = True

    def silent(self) -> bool:
        last = self.subscription.last_publish_at if self.subscription else None
        return self.lost or time.monotonic() - (last or self.started) > self.silent_after

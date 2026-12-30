"""Watching a PLC's tags by subscription, and asking again for the items the server refused."""

import asyncio
import contextlib
import logging
import time
from typing import TYPE_CHECKING, Any

from asyncua import Client, ua
from asyncua.common.subscription import Subscription

from station.opc.values import PUBLISH_MS, _monitor, _read_request
from station.opc.watch import STALE_AFTER, _Watch

if TYPE_CHECKING:
    from station.opc.link import OpcLink

log = logging.getLogger("uptime_hmi")

# Sampling and publishing at the fastest logging rate (10 Hz); an idle subscription still answers every second.
SLOW_PUBLISH_MS = 1000
KEEPALIVE_COUNT = 10


async def subscribe(link: OpcLink, client: Client, source: dict[str, Any]) -> None:
    """Watch `source`'s mappings in a new subscription, or fall back to polling if the server refuses one."""
    previous, link._watch, link._watching = link._watch, None, None
    held_slow, link._slow = link._slow, None
    for stale in (previous, held_slow):
        if stale is not None and stale.subscription is not None:
            with contextlib.suppress(Exception):
                await asyncio.wait_for(stale.subscription.delete(), link.write_timeout)
    tags = source["tags"]
    # One read first, so every mapping has a value before its first notification arrives.
    result = (
        await client.uaclient.read(_read_request([tag["node"] for tag in tags])) if tags else []
    )
    link._latest = {tag["id"]: data for tag, data in zip(tags, result, strict=False)}
    fast_ids = link._fast
    fast = tags if fast_ids is None else [tag for tag in tags if tag["id"] in fast_ids]
    slow = [] if fast_ids is None else [tag for tag in tags if tag["id"] not in fast_ids]
    link._watching = source
    opened = await _open_watch(link, client, fast, PUBLISH_MS)
    if opened is None:
        link._watch, link._slow, link._latest, link._polling = None, None, {}, True
        return
    link._watch = opened
    if slow:
        link._slow = await _open_watch(link, client, slow, SLOW_PUBLISH_MS)
        if link._slow is None:
            # The slow group falls back to reads; the fast subscription stays up.
            for tag in slow:
                link._watch.mark_polled(tag)


async def _open_watch(
    link: OpcLink, client: Client, tags: list[dict[str, Any]], interval: int
) -> _Watch | None:
    handles = {handle: tag for handle, tag in enumerate(tags, 1)}
    watch = _Watch(link, {handle: tag["id"] for handle, tag in handles.items()})
    params = ua.CreateSubscriptionParameters(
        RequestedPublishingInterval=interval,
        RequestedLifetimeCount=30 * KEEPALIVE_COUNT,
        RequestedMaxKeepAliveCount=KEEPALIVE_COUNT,
        PublishingEnabled=True,
    )
    subscription = Subscription(client.uaclient.session, params, watch)
    try:
        revised = await subscription.init()
        watch.subscription = subscription
        keepalive = revised.RevisedPublishingInterval * revised.RevisedMaxKeepAliveCount
        watch.silent_after = max(STALE_AFTER, 3 * keepalive) / 1000
        requests = {handle: _monitor(handle, tag, interval) for handle, tag in handles.items()}
        outcome = await _create_items(subscription, requests)
        watch.next_handle = max(handles, default=0)
        for handle, result in outcome.items():
            if isinstance(result, ua.StatusCode):
                watch.mark_polled(handles[handle])
        return watch
    except ua.UaStatusCodeError as error:
        log.info("OPC UA server refused a subscription (%s); polling instead", error)
        if subscription.subscription_id is not None:
            with contextlib.suppress(Exception):
                await asyncio.wait_for(subscription.delete(), link.write_timeout)
        return None


async def _create_items(
    subscription: Subscription, requests: dict[int, ua.MonitoredItemCreateRequest]
) -> dict[int, Any]:
    """Ask for the monitored items: per handle the server's answer, a status code where it refused."""
    created = await subscription.create_monitored_items(requests.values()) if requests else []
    outcome = dict(zip(requests, created, strict=True))
    # Servers without deadband support refuse the filter, not the item.
    retry = [
        requests[handle]
        for handle, result in outcome.items()
        if isinstance(result, ua.StatusCode) and requests[handle].RequestedParameters.Filter
    ]
    for request in retry:
        request.RequestedParameters.Filter = None
    if retry:
        handled = (request.RequestedParameters.ClientHandle for request in retry)
        outcome.update(zip(handled, await subscription.create_monitored_items(retry), strict=True))
    return outcome


async def retry_monitors(link: OpcLink, client: Client, source: dict[str, Any]) -> None:
    """Ask the server again for items it refused or that later lost monitoring."""
    for watch in (link._watch, link._slow):
        if watch is None or watch.subscription is None:
            continue
        await _retry_watch(link, client, source, watch)


async def _retry_watch(
    link: OpcLink, client: Client, source: dict[str, Any], watch: _Watch
) -> None:
    due = [tag for tag in watch.polled if time.monotonic() >= watch.retry_at.get(tag["id"], 0)]
    if not due:
        return
    requests: dict[int, ua.MonitoredItemCreateRequest] = {}
    by_handle: dict[int, dict[str, Any]] = {}
    for tag in due:
        watch.next_handle += 1
        by_handle[watch.next_handle] = tag
        interval = SLOW_PUBLISH_MS if watch is link._slow else PUBLISH_MS
        requests[watch.next_handle] = _monitor(watch.next_handle, tag, interval)
    try:
        outcome = await _create_items(watch.subscription, requests)
    except Exception:
        for tag in due:
            watch.backoff(tag["id"])
        return
    if (
        source is not link._source
        or client is not link._client
        or watch not in (link._watch, link._slow)
    ):
        return
    for handle, result in outcome.items():
        tag = by_handle[handle]
        if isinstance(result, ua.StatusCode):
            watch.backoff(tag["id"])
        else:
            watch.handles[handle] = tag["id"]
            watch.monitored(tag["id"])

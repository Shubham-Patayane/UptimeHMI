"""The steady refresh of one OPC UA session: open it, subscribe, heartbeat, and read what is not pushed."""

from typing import Any

from station.core import wire
from station.opc.subscribe import retry_monitors, subscribe
from station.opc.values import _decode, _read_request
from station.opc.watch import STALE_AFTER


async def refresh(link: Any) -> None:
    """Open the session when there is none, then heartbeat it and read what is not pushed."""
    try:
        source = link._source
        if source is None:
            return
        if link._reopen:
            link._reopen = False
            await link._release()
        client = link._client or await link._open(source["endpoint"])
        source = link._source
        if source is None or client is not link._client:
            return
        if not link._polling and link._watching is not source:
            await subscribe(link, client, source)
            if source is not link._source or client is not link._client:
                return
        tags = source["tags"]
        watches = [watch for watch in (link._watch, link._slow) if watch is not None]
        if not watches:
            polled = tags
        elif any(watch.silent() for watch in watches):
            raise TimeoutError("Subscription stopped publishing")
        else:
            polled = [tag for watch in watches for tag in watch.polled]
        data = dict(link._latest)
        if link._polling or polled:
            # ServerStatus.CurrentTime doubles as the heartbeat before a tag is mapped.
            nodes = [tag["node"] for tag in polled] or ["i=2258"]
            started = wire.now()
            result = await client.uaclient.read(_read_request(nodes))
            if source is not link._source or client is not link._client:
                return
            if wire.now() - started > STALE_AFTER or (
                not polled and not result[0].StatusCode.is_good()
            ):
                raise TimeoutError("Read overdue or heartbeat failed")
            data.update(zip((tag["id"] for tag in polled), result, strict=False))
        if watches and not link._polling:
            await retry_monitors(link, client, source)
            if source is not link._source or client is not link._client:
                return
        readings, faults, quality = _decode(tags, data)
        link._readings = readings
        link._quality = quality
        message = (
            "Connected · polling (the server refused a subscription)"
            if link._polling
            else "Connected"
        )
        link._health = {
            "state": "online",
            "message": message,
            "lastRead": wire.now(),
            "faults": faults,
        }
    except Exception as error:
        if link._source:
            link._retry(error, link._source)
        await link._release()

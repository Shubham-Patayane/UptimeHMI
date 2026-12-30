"""Passes a panel's requests on to the station process that answers them."""

import asyncio
import contextlib
from collections.abc import AsyncIterator, Callable

import httpx
import websockets
from fastapi import Request, WebSocket, WebSocketDisconnect
from fastapi.responses import Response, StreamingResponse

from station.core.wire import SAVE_LIMIT
from station.runtime.app import event
from station.server.replies import read_body
from station.server.sessions import Identity
from station.server.worker_link import Entry, NotRunning, Worker
from station.widgets.custom import INSTALL_LIMIT

_BODY_LIMIT = 128 * 1024


async def _relay(
    upstream: httpx.Response,
    valid: Callable[[], bool],
    closing: asyncio.Event,
    streams: set[asyncio.Event],
) -> AsyncIterator[str]:
    """Pass a station's event stream through; end it when the session lapses or the server stops."""
    chunks = upstream.aiter_text()
    pending: asyncio.Future[str] = asyncio.ensure_future(anext(chunks))
    ending = asyncio.ensure_future(closing.wait())
    try:
        while True:
            done, _ = await asyncio.wait(
                {pending, ending}, timeout=1, return_when=asyncio.FIRST_COMPLETED
            )
            if closing.is_set():
                yield event("stopped", {})
                return
            if not valid():
                yield event("expired", {})
                return
            if pending in done:
                try:
                    chunk = pending.result()
                except StopAsyncIteration, httpx.HTTPError:
                    return
                yield chunk
                pending = asyncio.ensure_future(anext(chunks))
    finally:
        streams.discard(closing)
        pending.cancel()
        ending.cancel()
        with contextlib.suppress(Exception):
            await upstream.aclose()


def _forward_limit(path: str) -> int:
    if path == "command":
        return SAVE_LIMIT
    if path == "custom-widgets":
        return INSTALL_LIMIT
    return _BODY_LIMIT


async def forward(
    entry: Entry, worker: Worker, request: Request, path: str, identity: Identity
) -> Response:
    body = await read_body(request, _forward_limit(path))
    headers = worker.headers(identity.user)
    if "content-type" in request.headers:
        headers["content-type"] = request.headers["content-type"]
    streaming = request.method == "GET" and path == "stream"
    outgoing = worker.http.build_request(
        request.method,
        f"/api/{path}",
        params=request.query_params,
        content=body,
        headers=headers,
        timeout=httpx.Timeout(30, read=None) if streaming else 30,
    )
    try:
        upstream = await worker.http.send(outgoing, stream=streaming)
    except httpx.HTTPError:
        raise NotRunning from None
    if streaming and upstream.status_code == 200:
        closing = asyncio.Event()
        entry.streams.add(closing)
        return StreamingResponse(
            _relay(upstream, identity.valid, closing, entry.streams),
            media_type="text/event-stream",
            headers={"X-Accel-Buffering": "no"},
        )
    if streaming:
        await upstream.aread()
        await upstream.aclose()
    policy = upstream.headers.get("content-security-policy")
    return Response(
        upstream.content,
        upstream.status_code,
        media_type=upstream.headers.get("content-type", "application/json"),
        headers={"Content-Security-Policy": policy} if policy else None,
    )


async def bridge(socket: WebSocket, worker: Worker, identity: Identity) -> None:
    """Join a panel's live socket to the station's, for as long as the session lasts."""
    await socket.accept()
    uri = f"ws://127.0.0.1:{worker.port}/api/live"
    try:
        async with websockets.connect(
            uri, additional_headers=worker.headers(identity.user)
        ) as upstream:

            async def to_worker() -> None:
                while True:
                    await upstream.send(await socket.receive_text())

            async def to_browser() -> None:
                async for message in upstream:
                    await socket.send_text(
                        message if isinstance(message, str) else message.decode()
                    )

            tasks = [asyncio.create_task(to_worker()), asyncio.create_task(to_browser())]
            pending = set(tasks)
            done: set[asyncio.Task[None]] = set()
            while identity.valid() and not done:
                finished, pending = await asyncio.wait(
                    pending, timeout=1, return_when=asyncio.FIRST_COMPLETED
                )
                done |= finished
            for task in pending:
                task.cancel()
            for task in done:
                with contextlib.suppress(Exception):
                    task.result()
            if not identity.valid():
                with contextlib.suppress(Exception):
                    await socket.close()
    except WebSocketDisconnect, OSError:
        return

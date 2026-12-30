"""Read-only monitor that receives sample batches from stations over HTTPS."""

import base64
import hmac
import re
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.responses import HTMLResponse, Response

from station.core import wire
from station.server.guard import Guard, install_errors
from station.server.replies import Json
from station.sync.archive import Archive
from station.sync.overview import overview
from station.sync.samples import valid_batch

HUB_CSP = "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'"
_ROUTE = re.compile(r"/api/stations/([a-z0-9_-]{1,40})/(samples|history)")
_BATCH_LIMIT = 512 * 1024


def _authorized(request: Request, expected: str) -> bool:
    return hmac.compare_digest(request.headers.get("authorization", "").encode(), expected.encode())


def _number(raw: str | None, default: int) -> float:
    if raw is None:
        return default
    try:
        return float(raw) if raw.strip() else 0
    except ValueError:
        return float("nan")


async def _read_batch(request: Request) -> object:
    chunks, size = [], 0
    async for chunk in request.stream():
        size += len(chunk)
        if size > _BATCH_LIMIT:
            return None
        chunks.append(chunk)
    try:
        return wire.loads(b"".join(chunks))
    except ValueError:
        return None


def create_hub_app(
    database: str, tokens: dict[str, str], password: str, *, tls: bool = False
) -> FastAPI:
    archive = Archive(database)
    viewer = "Basic " + base64.b64encode(f"viewer:{password}".encode()).decode()

    @asynccontextmanager
    async def lifetime(_: FastAPI) -> AsyncIterator[None]:
        try:
            yield
        finally:
            archive.close()

    app = FastAPI(
        lifespan=lifetime, openapi_url=None, docs_url=None, redoc_url=None, redirect_slashes=False
    )
    app.add_middleware(
        Guard, tls=tls, csp=HUB_CSP, blocked="Use the hub URL directly", same_origin_posts=False
    )
    install_errors(app, "Hub error")
    app.state.archive = archive

    @app.api_route(
        "/{path:path}", methods=["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"]
    )
    async def route(request: Request) -> Response:
        path = request.url.path
        match = _ROUTE.fullmatch(path)
        if request.method == "POST" and match and match[2] == "samples":
            station = match[1]
            token = tokens.get(station)
            if not token or not _authorized(request, f"Bearer {token}"):
                return Json("Invalid station credentials", 401)
            if request.headers.get("content-type") != "application/json":
                return Json("Expected JSON", 415)
            samples = await _read_batch(request)
            if not valid_batch(samples):
                return Json("Invalid sample batch", 400)
            if not archive.accept(station, samples):  # type: ignore[arg-type]
                return Json("Conflicting sample ID", 409)
            return Response(status_code=204, headers={"X-UptimeHMI-Ack": samples[-1]["id"]})  # type: ignore[index]
        if request.method != "GET":
            return Json("Not found", 404)
        if not _authorized(request, viewer):
            return Json(
                "Viewer credentials required",
                401,
                headers={"WWW-Authenticate": 'Basic realm="UptimeHMI monitor"'},
            )
        if path in ("/", "/api/stations"):
            stations = [archive.status(station) for station in tokens]
            return Json(stations) if path == "/api/stations" else HTMLResponse(overview(stations))
        if match and match[2] == "history" and match[1] in tokens:
            params = request.query_params
            since = _number(params.get("since"), 0)
            end = _number(params.get("end"), wire.MAX_SAFE_INTEGER)
            limit = _number(params.get("limit"), 100)
            if (
                not all(map(wire.is_safe_integer, (since, end, limit)))
                or since < 0
                or end < since
                or not 1 <= limit <= 500
            ):
                return Json("Invalid history range or limit", 400)
            return Json(archive.history(match[1], int(since), int(end), int(limit)))
        return Json("Not found", 404)

    return app

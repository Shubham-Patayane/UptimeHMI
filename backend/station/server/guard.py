"""Checks before any route runs: the host, the origin and the security headers."""

import logging
import re

from fastapi import FastAPI, Request
from fastapi.responses import Response
from starlette.datastructures import Headers, MutableHeaders
from starlette.exceptions import HTTPException
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from station.server.replies import Json, Reply

log = logging.getLogger("uptime_hmi")


LOCAL = re.compile(r"(localhost|127\.0\.0\.1)(:\d+)?")


# connect-src admits the loopback data logger of the UptimeHMI client app on the operator's own PC.
# img-src admits http(s) so camera widgets can show network camera streams and snapshots.
STATION_CSP = (
    "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: http: https:; "
    "connect-src 'self' http://127.0.0.1:*; frame-ancestors 'none'; base-uri 'none'"
)


def _opens_page(scope: Scope, headers: Headers) -> bool:
    """A window that goes from this PC's own screens to the server or back. The page itself holds no
    data, and what it asks for afterwards comes from its own origin."""
    return (
        scope["method"] == "GET"
        and headers.get("sec-fetch-dest") == "document"
        and "/api/" not in scope["path"]
    )


class Guard:
    """Security headers on every response; reject cross-site, rebinding and non-JSON writes."""

    def __init__(
        self, app: ASGIApp, *, tls: bool, csp: str, blocked: str, same_origin_posts: bool = True
    ) -> None:
        self.app = app
        self.tls = tls
        self.csp = csp
        self.blocked = blocked
        self.same_origin_posts = same_origin_posts

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] == "websocket":
            headers = Headers(scope=scope)
            host = headers.get("host", "")
            origin = headers.get("origin")
            expected = f"{'https' if self.tls else 'http'}://{host}"
            if (not self.tls and not LOCAL.fullmatch(host)) or (origin and origin != expected):
                await send({"type": "websocket.close", "code": 4403})
                return
            await self.app(scope, receive, send)
            return
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        async def secured(message: Message) -> None:
            if message["type"] == "http.response.start":
                headers = MutableHeaders(scope=message)
                headers["Cache-Control"] = "no-store"
                headers["X-Content-Type-Options"] = "nosniff"
                # A route may send a stricter policy of its own, such as the sandboxed custom widget frame.
                if "content-security-policy" not in headers:
                    headers["Content-Security-Policy"] = self.csp
            await send(message)

        headers = Headers(scope=scope)
        host = headers.get("host", "")
        origin = headers.get("origin")
        expected = f"{'https' if self.tls else 'http'}://{host}"
        site = headers.get("sec-fetch-site")
        problem = None
        if (
            (not self.tls and not LOCAL.fullmatch(host))
            or (self.same_origin_posts and origin and origin != expected)
            or (site and site not in ("none", "same-origin") and not _opens_page(scope, headers))
        ):
            problem = self.blocked
        elif (
            self.same_origin_posts
            and scope["method"] == "POST"
            and (origin != expected or headers.get("content-type") != "application/json")
        ):
            problem = "Expected same-origin JSON"
        if problem:
            await Json(problem, 403)(scope, receive, secured)
            return
        await self.app(scope, receive, secured)


def install_errors(app: FastAPI, fault: str) -> None:
    @app.exception_handler(Reply)
    async def reply(_: Request, error: Reply) -> Response:
        return Json(error.message, error.status)

    @app.exception_handler(HTTPException)
    async def not_found(_: Request, error: HTTPException) -> Response:
        return Json("Not found", 404 if error.status_code == 405 else error.status_code)

    @app.exception_handler(Exception)
    async def failure(_: Request, error: Exception) -> Response:
        log.exception("Request failed", exc_info=error)
        return Json(fault, 500)

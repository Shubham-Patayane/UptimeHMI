"""What a route answers with, and how a request body is read."""

from typing import Any

from fastapi import Request
from fastapi.responses import RedirectResponse, Response

from station.core import wire


class Json(Response):
    media_type = "application/json"

    def render(self, content: Any) -> bytes:
        return wire.dumps(content).encode()


class Reply(Exception):
    """End the request with a status and a message the panel can show."""

    def __init__(self, status: int, message: str | None) -> None:
        super().__init__(message)
        self.status = status
        self.message = message


_TOO_LARGE = "Request body is too large"


async def read_body(request: Request, limit: int = 128 * 1024) -> bytes:
    declared = request.headers.get("content-length")
    if declared is not None:
        try:
            length = int(declared)
        except ValueError:
            raise Reply(400, "Invalid request") from None
        if length > limit:
            raise Reply(400, _TOO_LARGE)
    chunks: list[bytes] = []
    size = 0
    async for chunk in request.stream():
        size += len(chunk)
        if size > limit:
            raise Reply(400, _TOO_LARGE)
        chunks.append(chunk)
    return b"".join(chunks)


async def json_body(request: Request, limit: int = 128 * 1024) -> Any:
    try:
        return wire.loads(await read_body(request, limit))
    except ValueError:
        raise Reply(400, "Invalid request") from None


def redirect(location: str) -> Response:
    return RedirectResponse(location, status_code=302)

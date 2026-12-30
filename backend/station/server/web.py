"""HTTP building blocks shared by the station, projects and hub servers."""

import asyncio
import re
from collections.abc import Callable
from pathlib import Path
from typing import Any

import uvicorn
from fastapi import FastAPI
from fastapi.responses import FileResponse, Response

from station.paths import built_ui
from station.server.config import WebConfig
from station.server.replies import Reply

DIST = built_ui()
_ASSET = re.compile(r"[\w.-]+", re.ASCII)
_MIME = {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript",
    ".css": "text/css",
    ".woff2": "font/woff2",
    ".svg": "image/svg+xml",
}


def client_file(name: str = "index.html") -> Response:
    """Serve the built React client. Unknown types and paths are not served."""
    mime = _MIME.get(Path(name).suffix)
    if not mime or not _ASSET.fullmatch(name):
        raise Reply(404, "Not found")
    path = DIST / name if name == "index.html" else DIST / "assets" / name
    if not path.is_file():
        raise Reply(404, "Client not built. Run npm run build.")
    return FileResponse(path, media_type=mime)


def asset_route(app: FastAPI) -> None:
    @app.get("/assets/{name}")
    async def asset(name: str) -> Response:
        return client_file(name)


class Service(uvicorn.Server):
    """uvicorn server whose shutdown first ends live streams, so open panels never hold it up."""

    def __init__(
        self,
        app: FastAPI,
        config: WebConfig | None = None,
        *,
        host: str = "127.0.0.1",
        port: int = 0,
        before_exit: Callable[[], bool] | None = None,
    ) -> None:
        super().__init__(
            uvicorn.Config(
                app,
                host=config.host if config else host,
                port=config.port if config else port,
                ssl_certfile=config.cert if config else None,
                ssl_keyfile=config.key if config else None,
                log_level="warning",
                timeout_graceful_shutdown=5,
                lifespan="on",
            )
        )
        self._before_exit = before_exit
        self._event_loop: asyncio.AbstractEventLoop | None = None

    async def serve(self, sockets: Any = None) -> None:
        self._event_loop = asyncio.get_running_loop()
        await super().serve(sockets)

    def _exit(self) -> None:
        if self._before_exit is None or self._before_exit():
            self.should_exit = True

    def handle_exit(self, sig: int, frame: Any) -> None:
        if self.should_exit:
            self.force_exit = True
            return
        self._exit()

    def stop(self) -> None:
        """Request shutdown from any thread."""
        if self._event_loop:
            self._event_loop.call_soon_threadsafe(self._exit)

    @property
    def bound_port(self) -> int:
        return self.servers[0].sockets[0].getsockname()[1]

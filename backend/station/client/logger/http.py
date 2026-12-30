"""Loopback API for the Data logging page."""

import hmac
import json
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any
from urllib.parse import parse_qs, urlsplit

from station.client.logger.constants import _BODY_LIMIT
from station.client.logger.errors import LinkError
from station.core.wire import InputError
from station.sync.config import is_safe_id


class _Server(ThreadingHTTPServer):
    daemon_threads = True
    service: Any


class _Handler(BaseHTTPRequestHandler):
    """Loopback API for the Data logging page. Only the server's page with this launch's token gets in."""

    server: _Server

    def log_message(self, format: str, *args: Any) -> None:
        pass

    def _send(self, status: int, body: Any = None, headers: dict[str, str] | None = None) -> None:
        data = b"" if body is None else json.dumps(body).encode()
        self.send_response(status)
        origin = self.headers.get("origin")
        if origin and self.server.service.allows(origin):
            self.send_header("Access-Control-Allow-Origin", origin)
        self.send_header("Vary", "Origin")
        self.send_header("Cache-Control", "no-store")
        for name, value in (headers or {}).items():
            self.send_header(name, value)
        if body is not None:
            self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def _allowed(self) -> bool:
        """Reject DNS rebinding, other sites and callers without this launch's token."""
        if self.headers.get("host") != f"127.0.0.1:{self.server.server_address[1]}":
            return False
        origin = self.headers.get("origin")
        return origin is None or self.server.service.allows(origin)

    def do_OPTIONS(self) -> None:
        if not self._allowed() or self.headers.get("origin") is None:
            return self._send(403, "Forbidden")
        self._send(
            204,
            headers={
                "Access-Control-Allow-Methods": "GET, PUT, POST",
                "Access-Control-Allow-Headers": "authorization, content-type",
                "Access-Control-Allow-Private-Network": "true",
                "Access-Control-Max-Age": "600",
            },
        )

    def _route(self) -> tuple[str, str] | None:
        if not self._allowed():
            self._send(403, "Forbidden")
            return None
        expected = f"Bearer {self.server.service.token}"
        if not hmac.compare_digest(
            self.headers.get("authorization", "").encode(), expected.encode()
        ):
            self._send(401, "Open this page from the UptimeHMI client app")
            return None
        url = urlsplit(self.path)
        project = parse_qs(url.query).get("project", [""])[0]
        if not is_safe_id(project):
            self._send(400, "Invalid project")
            return None
        return url.path, project

    def do_GET(self) -> None:
        route = self._route()
        if route is None:
            return
        path, project = route
        if path == "/sequences/status":
            return self._sequences(project, path, None)
        if path != "/status":
            return self._send(404, "Not found")
        self._send(200, self.server.service.status(project))

    def _sequences(self, project: str, path: str, body: Any) -> None:
        """Sequence host actions on this PC: status, authorise, start, stop and pairing."""
        host = self.server.service.sequences
        if host is None:
            return self._send(503, "Sequences cannot run on this PC")
        grant = body.get("grant") if isinstance(body, dict) else None
        actions = {
            ("GET", "/sequences/status"): lambda: host.call(host.describe(project)),
            ("POST", "/sequences/authorize"): lambda: host.call(host.authorise(project, grant)),
            ("POST", "/sequences/start"): lambda: host.call(host.start_run(project, grant)),
            ("POST", "/sequences/stop"): lambda: host.call(host.stop_run(project, grant)),
            ("POST", "/sequences/visit"): lambda: host.call(
                host.visit(project, body.get("ticket") if isinstance(body, dict) else None)
            ),
            ("PUT", "/sequences/pair"): lambda: host.call(
                host.pair(body.get("token") if isinstance(body, dict) else None)
            ),
        }
        action = actions.get((self.command, path))
        if action is None:
            return self._send(404, "Not found")
        try:
            result = action()
        except InputError as error:
            return self._send(409, str(error))
        except LinkError as error:
            return self._send(403 if error.denied else 502, str(error))
        self._send(200, result)

    def _body(self) -> Any:
        length = int(self.headers.get("content-length") or 0)
        if not 0 < length <= _BODY_LIMIT or self.headers.get("content-type") != "application/json":
            raise ValueError("Expected JSON")
        return json.loads(self.rfile.read(length))

    def do_POST(self) -> None:
        route = self._route()
        if route is None:
            return
        path, project = route
        try:
            body = self._body()
        except ValueError:
            return self._send(400, "Expected JSON")
        self._sequences(project, path, body)

    def do_PUT(self) -> None:
        route = self._route()
        if route is None:
            return
        path, project = route
        if path.startswith("/sequences/"):
            try:
                body = self._body()
            except ValueError:
                return self._send(400, "Expected JSON")
            return self._sequences(project, path, body)
        if path != "/config":
            return self._send(404, "Not found")
        length = int(self.headers.get("content-length") or 0)
        if not 0 < length <= _BODY_LIMIT or self.headers.get("content-type") != "application/json":
            return self._send(400, "Expected JSON settings")
        try:
            body = json.loads(self.rfile.read(length))
            status = self.server.service.configure(
                project,
                body.get("config") if isinstance(body, dict) else None,
                body.get("grant") if isinstance(body, dict) else None,
            )
        except ValueError as error:
            return self._send(
                400, str(error) if isinstance(error, InputError) else "Expected JSON settings"
            )
        except LinkError as error:
            return self._send(403 if error.denied else 502, str(error))
        self._send(200, status)


def _serve(service: Any, port: int = 0) -> _Server:
    server = _Server(("127.0.0.1", port), _Handler)
    server.service = service
    return server

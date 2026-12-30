"""Logging for one server: settings, project loggers, sync, and the loopback API."""

import contextlib
import json
import logging
import re
import secrets
import socket
import threading
from collections.abc import Callable
from http.server import ThreadingHTTPServer
from pathlib import Path
from typing import Any

from station.client.logger.constants import PRESENCE_SECONDS
from station.client.logger.errors import LinkError
from station.client.logger.http import _serve
from station.client.logger.link import LinkFactory, OpcFactory, PlcLink, ServerLink
from station.client.logger.nearby import NearbyLink
from station.client.logger.outbox import Outbox
from station.client.logger.project import ProjectLogger
from station.client.logger.upload import Uploader
from station.core.wire import InputError
from station.datalog import check_directory, validate_config
from station.opc import OpcLink
from station.sync.config import is_safe_id

log = logging.getLogger("uptime_hmi")


def client_id() -> str:
    """A stable, readable ID for this PC's folder on the server."""
    name = re.sub(r"[^a-z0-9-]+", "-", socket.gethostname().lower()).strip("-")[:30] or "client"
    candidate = f"{name}-{secrets.token_hex(3)}"
    return candidate if is_safe_id(candidate) else f"client-{secrets.token_hex(3)}"


class LoggerService:
    """Logging for one server: settings, project loggers, sync, and the loopback API for the page."""

    def __init__(
        self,
        folder: Path,
        origin: str,
        verify: Any = True,
        link: LinkFactory | None = None,
        opc: OpcFactory | None = None,
    ) -> None:
        self.folder, self.origin, self.verify = folder, origin, verify
        # The sequence host uses the same OPC UA identity, so a PLC trusts this PC once for both.
        self._opc: OpcFactory = opc or (lambda endpoints: OpcLink(endpoints, folder / "opc-client"))
        self.settings_file = folder / "datalog.json"
        self.settings = self._load()
        if not isinstance(self.settings.get("client"), str) or not is_safe_id(
            self.settings["client"]
        ):
            self.settings["client"] = client_id()
            self._save()
        self.token = secrets.token_urlsafe(24)
        self._link: LinkFactory = link or (
            lambda project, grant: ServerLink(origin, verify, project, grant)
        )
        self.outbox = Outbox(folder / "datalog-outbox.sqlite")
        self.loggers: dict[str, ProjectLogger] = {}
        self.uploaders: dict[str, Uploader] = {}
        self._lock = threading.Lock()
        self._http: ThreadingHTTPServer | None = None
        self._closing = threading.Event()
        self._presence: threading.Thread | None = None
        # The sequence host shares this loopback API and its per-launch token (see sequences/host.py).
        self.sequences: Any = None

    @property
    def client(self) -> str:
        return self.settings["client"]

    @property
    def default_directory(self) -> str:
        return str(Path.home() / "Documents" / "UptimeHMI logs")

    def _load(self) -> dict[str, Any]:
        try:
            data = json.loads(self.settings_file.read_text(encoding="utf-8"))
        except OSError, ValueError:
            return {"projects": {}}
        return (
            data
            if isinstance(data, dict) and isinstance(data.get("projects"), dict)
            else {"projects": {}}
        )

    def _save(self) -> None:
        self.folder.mkdir(parents=True, exist_ok=True)
        temporary = self.settings_file.with_suffix(".tmp")
        temporary.write_text(json.dumps(self.settings, indent=2), encoding="utf-8")
        temporary.replace(self.settings_file)

    def _key(self, project: str) -> str:
        return f"{self.origin} {project}"

    def start(self) -> int:
        """Resume saved logging and open the loopback API; returns its port."""
        for key, entry in list(self.settings["projects"].items()):
            origin, _, project = key.rpartition(" ")
            if origin == self.origin and is_safe_id(project):
                with contextlib.suppress(InputError, KeyError, TypeError):
                    self._apply(project, validate_config(entry["config"]), entry["grant"])
        self._presence = threading.Thread(
            target=self._report_presence, name="datalog-presence", daemon=True
        )
        self._presence.start()
        self._http = _serve(self)
        threading.Thread(target=self._http.serve_forever, name="datalog-api", daemon=True).start()
        return self.port

    def _report_presence(self) -> None:
        """Tell the server which projects this PC logs, so the server fills in when it stops."""
        links: dict[str, tuple[str, ServerLink]] = {}
        while not self._closing.wait(PRESENCE_SECONDS):
            for key, entry in list(self.settings["projects"].items()):
                origin, _, project = key.rpartition(" ")
                if origin != self.origin or not is_safe_id(project):
                    continue
                grant, logger = entry.get("grant"), self.loggers.get(key)
                held = links.get(key)
                if held is None or held[0] != grant:
                    if held:
                        held[1].close()
                    held = links[key] = (grant, self._link(project, grant))
                try:
                    held[1].presence(
                        {
                            "name": socket.gethostname()[:64] or self.client,
                            "state": logger.status["state"] if logger else "off",
                            "config": entry["config"],
                        }
                    )
                except LinkError as error:
                    if not error.denied:
                        break  # The server is away; its other projects would only time out too.
                except Exception:
                    log.exception("Cannot report logging of %s", project)
        for _, link in links.values():
            link.close()

    @property
    def port(self) -> int:
        return self._http.server_address[1] if self._http else 0

    def _apply(self, project: str, config: dict[str, Any], grant: str) -> None:
        key = self._key(project)
        if logger := self.loggers.pop(key, None):
            logger.stop()
        uploader = self.uploaders.pop(key, None)
        if uploader:
            uploader.stop()
        if not config["sync"]:
            self.outbox.drop(key)
        if config["enabled"]:
            link: Callable[[], Any] = (
                (
                    lambda: PlcLink(
                        lambda: self._plc_source(project, grant), self._opc, config["rate"]
                    )
                )
                if config["source"] == "plc"
                else (lambda: self._live_link(project, grant, config["tags"]))
            )
            logger = self.loggers[key] = ProjectLogger(project, config, link, self.outbox, key)
            logger.start()
        if config["sync"]:
            uploader = self.uploaders[key] = Uploader(
                key, self.outbox, lambda: self._link(project, grant)
            )
            uploader.start()

    def _live_link(self, project: str, grant: str, tags: list[str]) -> Any:
        """The live values of a project, from this PC's own station where it runs one."""
        local = self.sequences.local if self.sequences else None
        server = self._link(project, grant)
        return NearbyLink(server, lambda: local.address(project), tags) if local else server

    def allows(self, origin: str) -> bool:
        """The pages that may use this API: the server's, and this PC's own screens."""
        local = self.sequences.local if self.sequences else None
        return origin == self.origin or bool(local and origin == local.screens.origin)

    def _plc_source(self, project: str, grant: str) -> dict[str, Any]:
        """The project's PLC connection from the server, kept on disk for when the server is unreachable."""
        key = self._key(project)
        link = self._link(project, grant)
        try:
            found = link.source()
        except LinkError as error:
            cached = (self.settings["projects"].get(key) or {}).get("source")
            if error.denied or cached is None:
                raise
            return cached
        finally:
            link.close()
        # A settings save may hold the lock while it stops this logger; skip caching rather than wait.
        if self._lock.acquire(timeout=1):
            try:
                entry = self.settings["projects"].get(key)
                if entry is not None and entry.get("source") != found:
                    entry["source"] = found
                    self._save()
            finally:
                self._lock.release()
        return found

    def configure(self, project: str, raw: Any, grant: Any) -> dict[str, Any]:
        """Apply settings an operator saved on the page; the grant proves their access with the server."""
        if not is_safe_id(project):
            raise InputError("Invalid project")
        config = validate_config(raw)
        if config["enabled"]:
            check_directory(config["directory"])
        if not isinstance(grant, str) or not grant:
            raise LinkError("Sign in as an operator to change logging", denied=True)
        link = self._link(project, grant)
        try:
            holder = link.check()
        finally:
            link.close()
        if holder.get("client") != self.client:
            raise LinkError("This logging grant was issued for another PC", denied=True)
        with self._lock:
            key = self._key(project)
            self.settings["projects"][key] = {
                **self.settings["projects"].get(key, {}),
                "config": config,
                "grant": grant,
            }
            self._save()
            self._apply(project, config, grant)
        return self.status(project)

    def status(self, project: str) -> dict[str, Any]:
        key = self._key(project)
        entry = self.settings["projects"].get(key)
        logger, uploader = self.loggers.get(key), self.uploaders.get(key)
        return {
            "client": self.client,
            "project": project,
            "defaultDirectory": self.default_directory,
            "config": entry["config"] if entry else None,
            **(
                logger.status
                if logger
                else {
                    "state": "off",
                    "error": None,
                    "rows": 0,
                    "blank": 0,
                    "lastRow": None,
                    "file": None,
                    "sources": None,
                }
            ),
            "sync": uploader.status if uploader else None,
        }

    def summary(self) -> list[str]:
        """One line per project for the launcher window."""
        lines = []
        for key, logger in list(self.loggers.items()):
            state = logger.status
            line = f"{logger.project}: {state['state']} · {state['rows']} rows"
            if logger.config["source"] == "plc":
                line += " · from the PLC"
            if uploader := self.uploaders.get(key):
                line += f" · sync {uploader.status['state']}"
            if state["error"]:
                line += f" · {state['error']}"
            lines.append(line)
        return lines

    def stop(self) -> None:
        self._closing.set()
        if self._presence:
            self._presence.join(10)
        if self._http:
            self._http.shutdown()
            self._http.server_close()
        for worker in [*self.loggers.values(), *self.uploaders.values()]:
            worker.stop()
        self.outbox.close()

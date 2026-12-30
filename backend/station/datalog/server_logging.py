"""Data logging on the projects server itself, for projects an engineer turned it on for.

Each project gets the same logger the client app runs, reading live samples from the project's
worker over loopback instead of from the server's public API. Files go to
`<projects>/<project>/datalog-server/`, so they never mix with the folders synced clients write.
"""

import contextlib
from pathlib import Path
from typing import Any

import httpx

from station.client.logger import LinkError, ProjectLogger
from station.core.wire import InputError
from station.datalog import load_json, save_json, validate_config

_USER = {"name": "Server logging", "role": "engineer"}


class WorkerLink:
    """Live samples straight from a project's worker. Follows the worker across restarts."""

    def __init__(self, manager: Any, project: str) -> None:
        self._manager, self._project = manager, project
        self._http: httpx.Client | None = None
        self._port = 0

    def samples(self, since: int, rate: int, epoch: str) -> dict[str, Any]:
        entry = self._manager.entries.get(self._project)
        worker = entry.worker if entry else None
        if worker is None:
            raise LinkError("Project is not running.")
        if self._http is None or self._port != worker.port:
            self.close()
            self._http = httpx.Client(
                base_url=f"http://127.0.0.1:{worker.port}", timeout=5, trust_env=False
            )
            self._port = worker.port
        try:
            response = self._http.get(
                "/api/datalog/samples",
                params={"since": since, "rate": rate, "epoch": epoch},
                headers=worker.headers(_USER),
            )
        except httpx.HTTPError:
            raise LinkError("Project is not running.") from None
        if response.status_code >= 400:
            raise LinkError(f"Station error {response.status_code}")
        return response.json()

    def close(self) -> None:
        if self._http:
            self._http.close()
            self._http = None


class ServerLogs:
    """Server logging settings per project, and the running loggers."""

    def __init__(self, manager: Any, file: Path) -> None:
        self.manager, self.file = manager, file
        self.configs: dict[str, dict[str, Any]] = {}
        self.loggers: dict[str, ProjectLogger] = {}
        for project, raw in load_json(file).items():
            if project in manager.entries:
                with contextlib.suppress(InputError):
                    self._apply(project, validate_config(raw))

    def folder(self, project: str) -> Path:
        return Path(self.manager.directory) / project / "datalog-server"

    def _apply(self, project: str, config: dict[str, Any]) -> None:
        if logger := self.loggers.pop(project, None):
            logger.stop()
        self.configs[project] = config
        if config["enabled"]:
            logger = self.loggers[project] = ProjectLogger(
                project, config, lambda: WorkerLink(self.manager, project), None, project
            )
            logger.start()

    def pause(self, project: str) -> None:
        """Stop writing the project's files, keeping the settings."""
        if logger := self.loggers.pop(project, None):
            logger.stop()

    def resume(self, project: str) -> None:
        if config := self.configs.get(project):
            self._apply(project, config)

    def forget(self, project: str) -> None:
        self.pause(project)
        if self.configs.pop(project, None) is not None:
            save_json(self.file, self.configs)

    def configure(self, project: str, raw: Any) -> dict[str, Any]:
        """Apply settings from the page. The server picks the folder; sync and the PLC source do not apply."""
        if not isinstance(raw, dict):
            raise InputError("Expected logging settings")
        config = validate_config(
            {
                **raw,
                "directory": str(self.folder(project).resolve()),
                "sync": False,
                "source": "server",
            }
        )
        self._apply(project, config)
        save_json(self.file, self.configs)
        return self.status(project)

    def status(self, project: str) -> dict[str, Any]:
        logger = self.loggers.get(project)
        state = (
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
        )
        return {"config": self.configs.get(project), **state}

    def stop(self) -> None:
        for logger in self.loggers.values():
            logger.stop()

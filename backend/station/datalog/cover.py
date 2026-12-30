"""Logging on the server for a client PC that stopped.

Every client app reports, per project, what it logs and whether rows are being written. When a PC
that should be logging goes silent, or reports that it cannot log, the server records the same
signals itself into `<projects>/<project>/datalog-cover/<client>/`. It hands back as soon as the PC
reports that it logs again. The PC's last known settings are kept on disk, so a server that
restarts while the PC is down still fills in.
"""

import contextlib
import logging
import sqlite3
import threading
import time
from collections.abc import Callable
from pathlib import Path
from typing import Any

from station.client.logger import ProjectLogger
from station.core import wire
from station.core.wire import InputError
from station.datalog.config import validate_config
from station.datalog.plans import SyncPlans
from station.datalog.server_logging import ServerLogs, WorkerLink
from station.storage.audit import append_entries
from station.storage.files import load_json, save_json

log = logging.getLogger("uptime_hmi")
# Clients report every 2 s; three missed reports mean the PC is gone.
LOST_MS = 6_000
STEP_SECONDS = 1.0


class LogCover:
    """What each client PC should be logging, and the server's stand-in loggers."""

    def __init__(
        self,
        manager: Any,
        file: Path,
        plans: SyncPlans,
        server_logs: ServerLogs,
        permitted: Callable[[str, str], bool],
    ) -> None:
        """`permitted(user, project)` says whether the operator who turned logging on still may."""
        self._manager, self._file = manager, file
        self._plans, self._server_logs, self._permitted = plans, server_logs, permitted
        self._lock = threading.Lock()
        self._stop = threading.Event()
        self._thread: threading.Thread | None = None
        # (project, client) -> the stand-in logger and when it began.
        self.covers: dict[tuple[str, str], tuple[ProjectLogger, int]] = {}
        # (project, client) -> name, user, config, and live: seen, good (last time it logged), state.
        self.known: dict[tuple[str, str], dict[str, Any]] = {}
        started = wire.now()
        for project, clients in load_json(file).items():
            for client, saved in (clients if isinstance(clients, dict) else {}).items():
                with contextlib.suppress(InputError, KeyError, TypeError):
                    self.known[(project, client)] = {
                        "name": str(saved["name"]),
                        "user": str(saved["user"]),
                        "config": self._config(project, client, saved["config"]),
                        "seen": None,
                        # A PC gets the usual time to report after a server restart.
                        "good": started,
                        "state": "unknown",
                    }

    def folder(self, project: str, client: str) -> Path:
        return Path(self._manager.directory) / project / "datalog-cover" / client

    def _config(self, project: str, client: str, raw: Any) -> dict[str, Any]:
        """The PC's settings with this server's own folder; its path may not even be valid here."""
        if not isinstance(raw, dict):
            raise InputError("Expected logging settings")
        return validate_config(
            {
                **raw,
                "directory": str(self.folder(project, client).resolve()),
                "sync": False,
                "source": "server",
            }
        )

    def _save(self) -> None:
        saved: dict[str, dict[str, Any]] = {}
        for (project, client), item in self.known.items():
            saved.setdefault(project, {})[client] = {
                key: item[key] for key in ("name", "user", "config")
            }
        save_json(self._file, saved)

    def report(
        self, project: str, client: str, user: str, name: str, state: str, config: Any
    ) -> None:
        """One PC's regular sign of life for one project."""
        clean, now, key = self._config(project, client, config), wire.now(), (project, client)
        with self._lock:
            before = self.known.get(key)
            good = now if state == "logging" or before is None else before["good"]
            if not clean["enabled"] or (before and not before["config"]["enabled"]):
                good = now
            self.known[key] = {
                "name": name,
                "user": user,
                "config": clean,
                "seen": now,
                "good": good,
                "state": state,
            }
            if before is None or any(
                before[field] != self.known[key][field] for field in ("name", "user", "config")
            ):
                self._save()

    def forget(self, project: str, client: str) -> bool:
        """Stop filling in for a PC that will not come back. It returns by reporting again."""
        with self._lock:
            found = self.known.pop((project, client), None) is not None
            if found:
                self._save()
        return found

    def forget_project(self, project: str) -> None:
        """Its stand-in loggers end with the next step, once nothing asks for them any more."""
        with self._lock:
            kept = {key: item for key, item in self.known.items() if key[0] != project}
            if len(kept) < len(self.known):
                self.known = kept
                self._save()
        until = time.monotonic() + 5 * STEP_SECONDS
        while any(key[0] == project for key in list(self.covers)) and time.monotonic() < until:
            time.sleep(0.05)

    def _recorded_anyway(self, project: str, config: dict[str, Any]) -> bool:
        own = self._server_logs.configs.get(project)
        return bool(
            own
            and own["enabled"]
            and own["rate"] >= config["rate"]
            and set(config["tags"]) <= set(own["tags"])
        )

    def _needed(self, key: tuple[str, str], item: dict[str, Any]) -> bool:
        project, _ = key
        entry = self._manager.entries.get(project)
        return bool(
            entry
            and entry.worker
            and item["config"]["enabled"]
            and wire.now() - item["good"] >= LOST_MS
            and self._plans.plan(project)["cover"]
            and not self._recorded_anyway(project, item["config"])
            and self._permitted(item["user"], project)
        )

    def _journal(self, project: str, action: str, detail: str) -> None:
        with contextlib.suppress(OSError, RuntimeError, sqlite3.Error):
            append_entries(
                str(self._manager._database(project)),
                [{"actor": "Server", "action": action, "detail": detail}],
            )

    def step(self) -> None:
        """Begin and end stand-in logging to match what the PCs last reported."""
        with self._lock:
            known = dict(self.known)
        for key, item in known.items():
            project, client = key
            # Once begun, a stand-in keeps going through a short project restart.
            if key in self.covers or not self._needed(key, item):
                continue
            logger = ProjectLogger(
                project,
                item["config"],
                lambda project=project: WorkerLink(self._manager, project),
                None,
                client,
            )
            logger.start()
            self.covers[key] = (logger, wire.now())
            why = "no contact" if self._silent(item) else f"the PC reports: {item['state']}"
            self._journal(project, "Server took over logging", f"{item['name']} · {why}")
        for key, (logger, _) in list(self.covers.items()):
            item = known.get(key)
            if item and logger.config == item["config"] and self._still_needed(key, item):
                continue
            logger.stop()
            del self.covers[key]
            name = item["name"] if item else key[1]
            self._journal(
                key[0], "Server ended stand-in logging", f"{name} · {logger.status['rows']} rows"
            )

    def _still_needed(self, key: tuple[str, str], item: dict[str, Any]) -> bool:
        entry = self._manager.entries.get(key[0])
        return self._needed(key, item) or bool(
            entry and entry.worker is None and wire.now() - item["good"] >= LOST_MS
        )

    @staticmethod
    def _silent(item: dict[str, Any]) -> bool:
        return item["seen"] is None or wire.now() - item["seen"] >= LOST_MS

    def status(self) -> list[dict[str, Any]]:
        """Every PC and project the server knows from logging reports."""
        with self._lock:
            known = dict(self.known)
        covers = dict(self.covers)
        listed = []
        for (project, client), item in sorted(known.items()):
            cover = covers.get((project, client))
            listed.append(
                {
                    "project": project,
                    "client": client,
                    "name": item["name"],
                    "seen": item["seen"],
                    "online": not self._silent(item),
                    "enabled": item["config"]["enabled"],
                    "state": "unknown" if self._silent(item) else item["state"],
                    "cover": (
                        {
                            "since": cover[1],
                            "rows": cover[0].status["rows"],
                            "state": cover[0].status["state"],
                            "error": cover[0].status["error"],
                        }
                        if cover
                        else None
                    ),
                }
            )
        return listed

    def start(self) -> None:
        self._thread = threading.Thread(target=self._run, name="datalog-cover", daemon=True)
        self._thread.start()

    def _run(self) -> None:
        while not self._stop.wait(STEP_SECONDS):
            try:
                self.step()
            except Exception:
                log.exception("Stand-in logging step failed")

    def stop(self) -> None:
        self._stop.set()
        if self._thread:
            self._thread.join(15)
        for logger, _ in self.covers.values():
            logger.stop()
        self.covers.clear()

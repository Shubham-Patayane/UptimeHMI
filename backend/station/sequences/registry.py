"""Which machine runs each project's sequences, and what the paired client PCs reported last."""

import asyncio
import contextlib
import hashlib
import json
import os
import secrets
import tempfile
from pathlib import Path
from typing import Any

from station.core import wire
from station.storage.files import load_json, save_json

SERVER = "server"
ONLINE_MS = 5_000


def _digest(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


class Registry:
    """Host assignments and paired PCs, kept in `<projects>/.sequences/hosts.json`. Only token hashes are stored."""

    def __init__(self, folder: Path) -> None:
        self.file = folder / "hosts.json"
        try:
            loaded = json.loads(self.file.read_text(encoding="utf-8"))
        except OSError, ValueError:
            loaded = {}
        loaded = loaded if isinstance(loaded, dict) else {}
        self.clients: dict[str, dict[str, Any]] = loaded.get("clients") or {}
        self.projects: dict[str, dict[str, Any]] = loaded.get("projects") or {}
        self.seen: dict[str, int] = {}
        self.reports: dict[str, dict[str, Any]] = {}
        # The last run each host PC described, kept on disk: the server may have to go on with it.
        self.runs_file = folder / "runs.json"
        self.runs: dict[str, dict[str, Any]] = load_json(self.runs_file)
        # The acknowledgements last passed on to each station.
        self.acks: dict[str, list[dict[str, Any]]] = {}
        self.stops: dict[str, list[dict[str, Any]]] = {}
        # The host PC's run state last pushed to each station, with when: (state, ms).
        self.pushed: dict[str, tuple[str, int]] = {}
        # Projects being moved off this server: a station starting meanwhile must already refuse runs.
        self.moving: dict[str, str] = {}
        self.lock = asyncio.Lock()

    def save(self) -> None:
        self.file.parent.mkdir(parents=True, exist_ok=True)
        handle, temporary = tempfile.mkstemp(prefix=".hosts-", suffix=".tmp", dir=self.file.parent)
        try:
            with os.fdopen(handle, "w", encoding="utf-8") as out:
                json.dump({"clients": self.clients, "projects": self.projects}, out, indent=2)
            os.replace(temporary, self.file)
        except BaseException:
            with contextlib.suppress(OSError):
                os.unlink(temporary)
            raise

    def assignment(self, project: str) -> dict[str, Any]:
        return dict(self.projects.get(project) or {"host": SERVER, "pending": None, "version": 0})

    def assign(self, project: str, host: str, pending: str | None) -> None:
        previous = self.assignment(project)
        version = previous["version"] + 1
        before = self.projects.get(project)
        self.projects[project] = {"host": host, "pending": pending, "version": version}
        try:
            self.save()
        except BaseException:
            if before is None:
                self.projects.pop(project, None)
            else:
                self.projects[project] = before
            raise
        self.stops.pop(project, None)
        # A report describes the previous host's run, never the new host's.
        if host != previous["host"] or host == SERVER:
            self.reports.pop(project, None)

    def forget(self, project: str) -> None:
        """The project was deleted: a later one with the same ID starts on this server."""
        for held in (self.reports, self.stops, self.pushed, self.acks):
            held.pop(project, None)
        if self.projects.pop(project, None) is not None:
            self.save()
        if self.runs.pop(project, None) is not None:
            save_json(self.runs_file, self.runs)

    def run_state(self, project: str) -> tuple[str, int]:
        """The host PC's run as the station should see it, and for how many ms that holds: "running" or
        "idle" from a report while the PC counts as online, else "unknown"."""
        host = self.assignment(project)["host"]
        report = self.reports.get(project)
        if host == SERVER or report is None or not self.online(host):
            return "unknown", 0
        return ("running" if report["active"] else "idle"), ONLINE_MS - (
            wire.now() - self.seen[host]
        )

    def remember_run(self, project: str, host: str, report: dict[str, Any]) -> None:
        """Keep what is needed to continue this run. Written only when the run itself changes,
        not at every step; the PLC holds the step."""
        held = self.runs.get(project)
        run = {
            "host": host,
            "at": wire.now(),
            **{
                key: report[key]
                for key in ("control", "program", "by", "repeats", "runId", "station")
            },
            **{key: report["run"][key] for key in ("status", "elapsed", "executed")},
        }
        self.runs[project] = run
        fixed = ("host", "control", "program", "by", "runId", "status", "station")
        if held is None or any(held.get(key) != run[key] for key in fixed):
            with contextlib.suppress(OSError):
                save_json(self.runs_file, self.runs)

    def last_run(self, project: str) -> dict[str, Any]:
        """The host PC's last known run for the station, with its age in ms."""
        host, run = self.assignment(project)["host"], self.runs.get(project)
        if host == SERVER or run is None or run.get("host") != host:
            return {}
        report = self.reports.get(project)
        return {
            **{key: value for key, value in run.items() if key not in ("host", "at", "runId")},
            "age": max(0, wire.now() - run["at"]),
            # The PC could be in control right now: it answers, reaches the PLC and runs nothing.
            "ready": bool(
                self.online(host)
                and report
                and report["opc"] == "online"
                and not report["active"]
                and self.assignment(project)["pending"] is None
            ),
        }

    def name(self, host: str | None) -> str:
        if host is None:
            return ""
        return "this server" if host == SERVER else self.clients.get(host, {}).get("name", host)

    def label(self, project: str) -> str:
        """What the station is told: "" when it runs the sequences itself, else the host PC's name."""
        if project in self.moving:
            return self.moving[project]
        host = self.assignment(project)["host"]
        return "" if host == SERVER else self.name(host)

    def online(self, client: str) -> bool:
        return wire.now() - self.seen.get(client, -ONLINE_MS) < ONLINE_MS

    def register(self, client: str, name: str) -> str:
        token = secrets.token_urlsafe(32)
        self.clients[client] = {"name": name, "token": _digest(token), "at": wire.now()}
        self.save()
        return token

    def client_of(self, token: str) -> str | None:
        digest = _digest(token) if token else ""
        return next(
            (
                client
                for client, record in self.clients.items()
                if digest and secrets.compare_digest(record["token"], digest)
            ),
            None,
        )

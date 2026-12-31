"""A server, a client PC and a PLC as real processes, for the outage tests."""

import contextlib
import json
import os
import shutil
import sqlite3
import subprocess
import sys
import time
from datetime import datetime
from itertools import pairwise
from pathlib import Path
from typing import Any, ClassVar

import httpx

from simulators.opcua.server import DemoServer
from tests.station.conftest import Loop, spare_port, wait_for
from tests.station.plc_tags import SETPOINT, TANK

BACKEND = Path(__file__).resolve().parents[2]


PROJECT = "line"


# Writes the setpoint for as long as it runs: 40, 45, 40, 45 …
CYCLE = {
    "name": "Setpoint cycle",
    "steps": [
        {"kind": "write", "tag": "ua_setpoint", "value": 40},
        {"kind": "wait", "seconds": 0.5},
        {"kind": "write", "tag": "ua_setpoint", "value": 45},
        {"kind": "wait", "seconds": 0.5},
        {"kind": "jump", "tag": "ua_setpoint", "op": ">=", "value": 0, "to": 1},
    ],
}


def until(what: str, check: Any, timeout: float = 30) -> None:
    """Wait for something an operator would see, and say so."""
    started = time.monotonic()

    def attempt() -> None:
        try:
            result = check()
        except (httpx.HTTPError, OSError) as error:
            raise AssertionError(f"{what}: {error}") from None
        assert result, f"Never happened: {what}"

    wait_for(attempt, timeout=timeout, interval=0.2)
    print(f"    ok  {what} ({time.monotonic() - started:.1f} s)")


def happens(what: str) -> None:
    print(f"\n  >>  {what}")


class Process:
    """A server or client in its own process."""

    def __init__(self, *command: str, cwd: Path, log: Path, **env: str) -> None:
        self._log = log.open("ab")
        clean = {key: value for key, value in os.environ.items() if "UPTIME_HMI" not in key}
        self._process = subprocess.Popen(
            [sys.executable, *command],
            cwd=cwd,
            env={**clean, "PYTHONPATH": str(BACKEND), "PYTHONIOENCODING": "utf-8", **env},
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=self._log,
        )

    def line(self) -> str:
        assert self._process.stdout
        return self._process.stdout.readline().decode()

    def pull_the_plug(self) -> None:
        self._process.kill()
        self._end()

    def quit(self) -> None:
        assert self._process.stdin
        self._process.stdin.close()
        self._end()

    def _end(self) -> None:
        self._process.wait(30)
        assert self._process.stdout
        self._process.stdout.close()
        self._log.close()


class Plant:
    """One line: a PLC, the server that supervises it and the client PC beside the machine."""

    TAGS: ClassVar[list[dict[str, Any]]] = [SETPOINT, TANK]
    PROJECT: ClassVar[dict[str, Any]] = {"program": CYCLE}

    def __init__(self, root: Path) -> None:
        self.root = root
        self.server_folder, self.client_folder = root / "server", root / "client"
        self.server_folder.mkdir()
        self.origin = f"http://127.0.0.1:{spare_port()}"
        # How the client PC reaches the server; tests may put a cable here that can be cut.
        self.client_origin = self.origin
        self.loop = Loop()
        self.plc_port = spare_port()
        self.plc: DemoServer | None = None
        self.server: Process | None = None
        self.client: Process | None = None
        self.panel: dict[str, Any] = {}
        self.http = httpx.Client(timeout=10, trust_env=False)

    # --- power -------------------------------------------------------------------------------

    def start_plc(self) -> None:
        demo = DemoServer(self.plc_port, self.root / "plc", secure=True)
        self.plc = self.loop.run(demo.start())

    def stop_plc(self) -> None:
        assert self.plc
        plc, self.plc = self.plc, None
        self.loop.run(plc.stop())

    def start_server(self) -> None:
        # The command-line entry point, minus the step that regenerates TypeScript in the repository.
        program = "import station.cli as cli; cli.sync_shared = lambda: None; raise SystemExit(cli.projects())"
        self.server = Process(
            "-c",
            program,
            cwd=self.server_folder,
            log=self.root / "server.log",
            UPTIME_HMI_USAGE_PING="0",
            UPTIME_HMI_PROJECTS_PORT=self.origin.rsplit(":", 1)[1],
            UPTIME_HMI_PROJECT_ENDPOINTS=json.dumps(
                {PROJECT: f"opc.tcp://127.0.0.1:{self.plc_port}/uptimehmi"}
            ),
        )
        until("the server answers", lambda: self.get("/api/projects") is not None)

    def kill_server(self) -> None:
        assert self.server
        server, self.server = self.server, None
        server.pull_the_plug()

    def start_client(self) -> None:
        self.client = Process(
            "-m",
            "tests.station.client_pc",
            str(self.client_folder),
            self.client_origin,
            cwd=self.root,
            log=self.root / "client.log",
        )
        self.panel = json.loads(self.client.line())

    def kill_client(self) -> None:
        assert self.client
        client, self.client = self.client, None
        client.pull_the_plug()

    def quit_client(self) -> None:
        assert self.client
        client, self.client = self.client, None
        client.quit()

    def close(self) -> None:
        for process in (self.client, self.server):
            if process:
                process.pull_the_plug()
        self.http.close()
        if self.plc:
            self.stop_plc()
        self.loop.close()

    # --- what the panels do ------------------------------------------------------------------

    def get(self, path: str) -> Any:
        response = self.http.get(self.origin + path)
        assert response.status_code == 200, response.text
        return response.json()

    def post(self, path: str, body: Any) -> httpx.Response:
        return self.http.post(self.origin + path, json=body, headers={"origin": self.origin})

    def ask(self, path: str, body: Any) -> Any:
        response = self.post(path, body)
        assert response.status_code == 200, response.text
        return response.json() if response.content else None

    def local(self, method: str, path: str, body: Any = None) -> httpx.Response:
        """The client PC's own loopback API, which its panel uses."""
        return self.http.request(
            method,
            f"http://127.0.0.1:{self.panel['port']}{path}?project={PROJECT}",
            json=body,
            headers={"authorization": f"Bearer {self.panel['token']}"},
        )

    def events(self, name: str) -> Any:
        with self.http.stream("GET", f"{self.origin}/projects/{PROJECT}/api/stream") as stream:
            wanted, deadline = "", time.monotonic() + 10
            for line in stream.iter_lines():
                if line.startswith("event: "):
                    wanted = line[7:]
                elif line.startswith("data: ") and wanted == name:
                    return json.loads(line[6:])
                assert time.monotonic() < deadline, f"No {name} event"
        raise AssertionError(f"No {name} event")

    def command(self, body: dict[str, Any]) -> httpx.Response:
        return self.post(f"/projects/{PROJECT}/api/command", body)

    def connect(self, on: bool) -> httpx.Response:
        revision = self.events("config")["revision"]
        return self.command({"kind": "opc", "revision": revision, "connect": on})

    def trust(self, folder: Path, name: str) -> None:
        """What an administrator does once: exchange certificates with the PLC."""
        assert self.plc
        own = folder / "own" / "certs" / "client_certificate.der"
        until(f"{name} has a certificate", own.is_file)
        if name == "server":  # The client PC learns from the server which PLC to trust.
            (folder / "trusted" / "certs").mkdir(parents=True, exist_ok=True)
            shutil.copy(self.plc.server_der, folder / "trusted" / "certs" / "plc.der")
        shutil.copy(own, self.plc.trusted / f"{name}.der")

    def start_sequence(self) -> httpx.Response:
        issued = self.ask(f"/api/sequence-hosts/{PROJECT}/grants", {"client": self.panel["client"]})
        return self.local("POST", "/sequences/start", {"grant": issued["token"]})

    # --- what can be seen --------------------------------------------------------------------

    def project(self) -> dict[str, Any]:
        return next(item for item in self.get("/api/projects") if item["id"] == PROJECT)

    def server_sees_plc(self) -> bool:
        return self.project().get("opc") == "online" and "ua_tank" in self.events("feed")["values"]

    def listed(self) -> dict[str, Any]:
        """The client PC on the server's Clients list."""
        (client,) = self.get("/api/clients")
        (job,) = client["projects"]
        return {**client, **job}

    def covering(self) -> bool:
        cover = self.listed()["logging"]["cover"]
        return bool(cover and cover["rows"] > 0)

    def client_logs(self) -> bool:
        status = self.local("GET", "/status").json()
        return status["state"] == "logging" and status["rows"] > 0

    def client_rows(self) -> int:
        return self.local("GET", "/status").json()["rows"]

    def run_state(self) -> str:
        return self.local("GET", "/sequences/status").json()["run"]["status"]

    def setpoint_changes(self, seconds: float = 4) -> bool:
        """Whether something writes the PLC, read at the PLC itself."""
        assert self.plc
        seen, end = set(), time.monotonic() + seconds
        while time.monotonic() < end:
            seen.add(self.plc.plant.values["TempSetpoint"])
            time.sleep(0.1)
        return len(seen) > 1

    def activity(self) -> list[str]:
        """The project's whole activity log; panels only get the latest 100 lines."""
        file = self.server_folder / "data" / "projects" / PROJECT / "station.sqlite"
        with contextlib.closing(sqlite3.connect(file)) as db:
            rows = db.execute("SELECT actor, action, detail FROM entries ORDER BY rowid")
            return [f"{actor}: {action} · {detail}" for actor, action, detail in rows]

    def longest_gap(self, *folders: str) -> float:
        """The longest time without a row, in seconds, across CSV files the server holds."""
        project = self.server_folder / "data" / "projects" / PROJECT
        stamps = sorted(
            datetime.fromisoformat(line.split(",", 1)[0])
            for folder in folders
            for file in (project / folder / self.panel["client"]).glob("*.csv")
            for line in file.read_text(encoding="utf-8").splitlines()[1:]
        )
        assert len(stamps) > 10
        return max((b - a).total_seconds() for a, b in pairwise(stamps))

    def cover_files(self) -> list[Path]:
        folder = self.server_folder / "data" / "projects" / PROJECT / "datalog-cover"
        return list((folder / self.panel["client"]).glob("*.csv"))

    # --- the normal day ----------------------------------------------------------------------

    def set_up(self) -> None:
        self.start_plc()
        self.start_server()
        self.start_client()
        assert self.plc
        self.ask("/api/projects", {"action": "create", "id": PROJECT, "name": "Line 1"})
        config = self.events("config")
        saved = self.command(
            {
                "kind": "save",
                "revision": config["revision"],
                "project": {
                    **config["project"],
                    "opc": {"endpoint": self.plc.endpoint, "tags": self.TAGS},
                    **self.PROJECT,
                },
            }
        )
        assert saved.status_code == 200, saved.text
        assert self.connect(True).status_code == 200
        self.trust(self.server_folder / "data/projects" / PROJECT / "opc-client", "server")
        client = self.panel["client"]
        token = self.ask("/api/sequence-hosts/clients", {"client": client, "name": "Line PC"})
        assert self.local("PUT", "/sequences/pair", token).status_code == 200
        self.ask(f"/api/sequence-hosts/{PROJECT}/assign", {"host": client})
        self.trust(self.client_folder / "opc-client", "line-pc")
        grant = self.ask("/api/datalog/grants", {"project": PROJECT, "client": client})
        settings = {
            "enabled": True,
            "tags": ["ua_setpoint", "ua_tank"],
            "rate": 2,
            "formats": ["csv"],
            "rotation": 60,
            "directory": str(self.root / "client-logs"),
            "sync": True,
            "source": "plc",
        }
        configured = self.local("PUT", "/config", {"config": settings, "grant": grant["token"]})
        assert configured.status_code == 200, configured.text

    def normal_day(self) -> None:
        """Everything is up, the client logs and its sequence runs."""
        print("\n  --  Normal operation")
        if self.plc is None:
            self.start_plc()
        if self.server is None:
            self.start_server()
        if self.client is None:
            self.start_client()
        until("the server reads the PLC", self.server_sees_plc, 45)
        until("the client logs straight from the PLC", self.client_logs, 45)

        def running() -> bool:
            return self.run_state() == "running" or self.start_sequence().status_code == 200

        until("the client runs the sequence", running, 45)
        until(
            "the server sees the client logging and running",
            lambda: (
                self.listed()["online"]
                and self.listed()["logging"]["state"] == "logging"
                and self.listed()["logging"]["cover"] is None
                and self.listed()["sequences"]["run"] == "running"
            ),
        )

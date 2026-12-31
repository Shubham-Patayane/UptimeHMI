"""How many projects can one server run on this computer?

Starts a real projects server in a temporary folder, adds running projects in stages and prints what
each stage costs. Every project holds its own encrypted OPC UA session to a simulated PLC and has 12
mapped tags. The test stops early when little memory is left, so it does not bring the computer to a halt.

    uv run python tools/load_projects.py --stages 10 25 50 100

Windows only: it asks Windows for memory and processor use.
"""

from __future__ import annotations

import argparse
import asyncio
import ctypes
import json
import os
import shutil
import socket
import subprocess
import sys
import tempfile
import threading
import time
from pathlib import Path
from typing import Any

import httpx
from asyncua import Client

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))

from simulators.opcua.plant import D
from simulators.opcua.server import DemoServer
from station.core.project import DEMO_PROJECT, parse_project
from station.opc.identity import APPLICATION_URI
from station.storage.journal import Journal

WATCHED = 5


class _Memory(ctypes.Structure):
    _fields_ = [
        ("length", ctypes.c_ulong),
        ("load", ctypes.c_ulong),
        ("total", ctypes.c_ulonglong),
        ("free", ctypes.c_ulonglong),
        *((name, ctypes.c_ulonglong) for name in ("a", "b", "c", "d", "e")),
    ]


def free_mb() -> float:
    memory = _Memory()
    memory.length = ctypes.sizeof(memory)
    ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(memory))
    return memory.free / 2**20


def processes(root: int) -> dict[int, tuple[float, float]]:
    """Private memory (MB) and processor seconds of a process and everything it started."""
    script = (
        "Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId,"
        "PrivatePageCount,KernelModeTime,UserModeTime | ConvertTo-Json -Compress"
    )
    found = subprocess.run(
        ["powershell", "-NoProfile", "-Command", script], capture_output=True, text=True, check=True
    )
    rows = json.loads(found.stdout)
    family = {root}
    while more := {r["ProcessId"] for r in rows if r["ParentProcessId"] in family} - family:
        family |= more
    return {
        r["ProcessId"]: (
            r["PrivatePageCount"] / 2**20,
            (r["KernelModeTime"] + r["UserModeTime"]) / 1e7,
        )
        for r in rows
        if r["ProcessId"] in family
    }


def spare_port() -> int:
    with socket.socket() as probe:
        probe.bind(("127.0.0.1", 0))
        return int(probe.getsockname()[1])


async def serve_plc(root: Path, port: int) -> None:
    await DemoServer(port, root, secure=True).start()
    print("ready", flush=True)
    await asyncio.Event().wait()


def make_projects(folder: Path, count: int, endpoint: str, identity: Path) -> list[str]:
    nodes = [
        name for name, (kind, _, _) in DemoServer(0, folder / "x").plant.NODES.items() if kind == D
    ]
    tags = [
        {
            "id": f"ua_{name}",
            "label": name,
            "type": "number",
            "unit": "",
            "min": 0,
            "max": 100,
            "node": f"ns=1;s={name}",
            "writable": False,
        }
        for name in nodes
    ]
    ids = [f"load-{index:03}" for index in range(count)]
    for project in ids:
        home = folder / "data" / "projects" / project
        home.mkdir(parents=True)
        shutil.copytree(identity, home / "opc-client")
        saved = {**DEMO_PROJECT, "name": project, "opc": {"endpoint": endpoint, "tags": tags}}
        journal = Journal(str(home / "station.sqlite"))
        journal.save("project", parse_project(saved))
        journal.close()
    print(f"{count} projects, {len(tags)} PLC tags each")
    return ids


async def feed_gaps(origin: str, project: str, seconds: float) -> list[float]:
    """Time between live updates as one panel sees them; 0.5 s is right."""
    gaps: list[float] = []
    async with (
        httpx.AsyncClient(timeout=20, trust_env=False) as http,
        http.stream("GET", f"{origin}/projects/{project}/api/stream") as stream,
    ):
        last, end = None, time.monotonic() + seconds
        async for line in stream.aiter_lines():
            now = time.monotonic()
            if line == "event: feed":
                if last is not None:
                    gaps.append(now - last)
                last = now
            if now > end:
                break
    return gaps


async def first_event(http: httpx.AsyncClient, address: str, name: str) -> Any:
    async with http.stream("GET", address) as stream:
        wanted = ""
        async for line in stream.aiter_lines():
            if line.startswith("event: "):
                wanted = line[7:]
            elif line.startswith("data: ") and wanted == name:
                return json.loads(line[6:])
    raise RuntimeError(f"No {name} event")


async def bring_up(origin: str, projects: list[str]) -> None:
    """Start projects and connect their PLC, four at a time."""
    slots = asyncio.Semaphore(4)
    async with httpx.AsyncClient(timeout=60, trust_env=False, headers={"origin": origin}) as http:

        async def one(project: str) -> None:
            async with slots:
                body = {"action": "start", "id": project}
                (await http.post(f"{origin}/api/projects", json=body)).raise_for_status()
                base = f"{origin}/projects/{project}/api"
                for _ in range(120):
                    listed = (await http.get(f"{origin}/api/projects")).json()
                    if next(p for p in listed if p["id"] == project)["state"] == "running":
                        break
                    await asyncio.sleep(0.5)
                config = await first_event(http, f"{base}/stream", "config")
                body = {"kind": "opc", "connect": True, "revision": config["revision"]}
                (await http.post(f"{base}/command", json=body)).raise_for_status()

        await asyncio.gather(*(one(project) for project in projects))


async def online(origin: str) -> int:
    async with httpx.AsyncClient(timeout=60, trust_env=False) as http:
        listed = (await http.get(f"{origin}/api/projects")).json()
    return sum(project.get("opc") == "online" for project in listed)


async def measure(origin: str, running: list[str], server: int, seconds: float) -> str:
    watched = running[:: max(1, len(running) // WATCHED)][:WATCHED]
    before, started = processes(server), time.monotonic()
    listing: list[float] = []

    async def overview() -> None:
        async with httpx.AsyncClient(timeout=60, trust_env=False) as http:
            while time.monotonic() - started < seconds:
                asked = time.monotonic()
                await http.get(f"{origin}/api/projects")
                listing.append(time.monotonic() - asked)
                await asyncio.sleep(1)

    results = await asyncio.gather(
        overview(), *(feed_gaps(origin, project, seconds) for project in watched)
    )
    after, took = processes(server), time.monotonic() - started
    gaps = sorted(gap for found in results[1:] for gap in found or [])
    cores = sum(after[pid][1] - before[pid][1] for pid in after if pid in before) / took
    memory = sum(used for used, _ in after.values())
    return (
        f"{len(running):>8} {await online(origin):>7} {memory:>9.0f} {memory / len(running):>8.0f}"
        f" {free_mb():>8.0f} {cores:>6.2f} {gaps[len(gaps) // 2]:>8.2f} {gaps[-1]:>8.2f}"
        f" {max(listing) * 1000:>8.0f}"
    )


async def climb(args: argparse.Namespace, origin: str, ids: list[str], server: int) -> None:
    print("projects  online  memoryMB MB/proj   freeMB  cores  update(s)  worst  list(ms)")
    running: list[str] = []
    for stage in args.stages:
        while len(running) < stage:
            if free_mb() < args.keep_free:
                print(f"Stopped at {len(running)} projects: only {free_mb():.0f} MB memory left.")
                return
            batch = ids[len(running) : min(stage, len(running) + 5)]
            await bring_up(origin, batch)
            running += batch
        for _ in range(60):
            if await online(origin) == len(running):
                break
            await asyncio.sleep(0.5)
        await asyncio.sleep(3)
        print(await measure(origin, running, server, args.seconds), flush=True)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--stages", type=int, nargs="+", default=[10, 25, 50, 75, 100])
    parser.add_argument("--seconds", type=float, default=8, help="how long to measure each stage")
    parser.add_argument("--keep-free", type=float, default=1500, help="stop below this many MB")
    parser.add_argument("--plc", nargs=2, help=argparse.SUPPRESS)
    args = parser.parse_args()
    if args.plc:
        asyncio.run(serve_plc(Path(args.plc[0]), int(args.plc[1])))
        return
    folder = Path(tempfile.mkdtemp(prefix="uptime-load-"))
    started: list[subprocess.Popen[Any]] = []
    try:
        port, web = spare_port(), spare_port()
        plc = subprocess.Popen(
            [sys.executable, __file__, "--plc", str(folder / "plc"), str(port)],
            stdout=subprocess.PIPE,
            text=True,
        )
        started.append(plc)
        assert plc.stdout
        while (line := plc.stdout.readline()) and line.strip() != "ready":
            pass
        # Keep reading: a full pipe would stop the PLC.
        threading.Thread(target=plc.stdout.read, daemon=True).start()
        identity = folder / "identity"

        async def identify() -> None:
            client = Client("opc.tcp://127.0.0.1:1")
            client.application_uri = APPLICATION_URI
            await client.setup_self_signed_certificate(
                identity / "own" / "private" / "private_key.pem",
                identity / "own" / "certs" / "client_certificate.der",
            )

        asyncio.run(identify())
        plc_files = DemoServer(port, folder / "plc", secure=True)
        (identity / "trusted" / "certs").mkdir(parents=True)
        shutil.copy(plc_files.server_der, identity / "trusted" / "certs" / "plc.der")
        shutil.copy(identity / "own" / "certs" / "client_certificate.der", plc_files.trusted)
        endpoint = plc_files.endpoint
        ids = make_projects(folder, max(args.stages), endpoint, identity)
        log = (folder / "server.log").open("wb")
        server = subprocess.Popen(
            [
                sys.executable,
                "-c",
                "import station.cli as cli; cli.sync_shared = lambda: None; cli.projects()",
            ],
            cwd=folder,
            stdout=log,
            stderr=log,
            env={
                **os.environ,
                "PYTHONPATH": str(ROOT / "backend"),
                "UPTIME_HMI_USAGE_PING": "0",
                "UPTIME_HMI_PROJECTS_PORT": str(web),
                "UPTIME_HMI_PROJECT_ENDPOINTS": json.dumps(dict.fromkeys(ids, endpoint)),
            },
        )
        started.append(server)
        origin = f"http://127.0.0.1:{web}"
        for _ in range(120):
            try:
                httpx.get(f"{origin}/api/projects", timeout=5, trust_env=False)
                break
            except httpx.HTTPError:
                time.sleep(0.5)
        print(f"Free memory before: {free_mb():.0f} MB")
        asyncio.run(climb(args, origin, ids, server.pid))
    except BaseException:
        if (log_file := folder / "server.log").is_file():
            print(log_file.read_text(encoding="utf-8", errors="replace")[-3000:])
        raise
    finally:
        for process in reversed(started):
            subprocess.run(
                ["taskkill", "/PID", str(process.pid), "/T", "/F"], capture_output=True, check=False
            )
            process.wait()
        shutil.rmtree(folder, ignore_errors=True)


if __name__ == "__main__":
    main()

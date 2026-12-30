"""Starts a station process: on the projects server, and on a client PC that runs a project too."""

import asyncio
import contextlib
import re
import secrets
import sys
from pathlib import Path
from typing import Any

import httpx

from station.server.worker_link import Worker, _worker_environment

_START_SECONDS = 30


async def start_worker(
    database: Path,
    station_id: str,
    opc_root: Path,
    endpoints: str,
    sequence_host: str = "",
    client_side: bool = False,
) -> tuple[Worker, dict[str, Any]]:
    """The running process and its first status. `client_side` is a station on a client PC."""
    secret = secrets.token_hex(32)
    # A packaged app has no `-m`; it starts another copy of itself in worker mode.
    is_packaged = getattr(sys, "frozen", False) or "__compiled__" in globals()
    command = (
        [sys.executable, "--worker"]
        if is_packaged
        else [sys.executable, "-m", "station.server.worker"]
    )
    process = await asyncio.create_subprocess_exec(
        *command,
        "--database",
        str(database),
        "--station-id",
        station_id,
        "--opc-root",
        str(opc_root),
        "--endpoints",
        endpoints,
        "--sequence-host",
        sequence_host,
        *(["--client-side"] if client_side else []),
        stdin=asyncio.subprocess.PIPE,
        stdout=asyncio.subprocess.PIPE,
        env=_worker_environment(secret),
    )
    worker: Worker | None = None
    try:
        assert process.stdout is not None
        line = await asyncio.wait_for(process.stdout.readline(), _START_SECONDS)
        port = re.fullmatch(rb"PORT (\d+)\s*", line)
        if port is None:
            raise RuntimeError("Worker did not report its port")
        worker = Worker(process, int(port[1]), secret)
        async with asyncio.timeout(_START_SECONDS):
            while True:
                if process.returncode is not None:
                    raise RuntimeError(f"Worker exited during start ({process.returncode})")
                with contextlib.suppress(httpx.HTTPError):
                    return worker, await worker.status()
                await asyncio.sleep(0.1)
    except BaseException:
        with contextlib.suppress(ProcessLookupError):
            process.kill()
        await process.wait()
        if worker:
            await worker.close()
        raise

"""The problem report of a server, for its admins to download."""

from pathlib import Path
from typing import Any

from fastapi import FastAPI, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import Response

from station.client.pairing import lan_addresses
from station.server.sessions import Sessions
from station.support.report import file_name, problem_report


def install_problem_report(app: FastAPI, base: Path, manager: Any, sessions: Sessions) -> None:
    @app.get("/api/problem-report")
    async def report(request: Request) -> Response:
        sessions.administrator(request)
        await manager.refresh()
        listed = [entry.status() for entry in manager.entries.values()]
        content = await run_in_threadpool(
            problem_report, base, addresses=lan_addresses(), listed=listed
        )
        return Response(
            content,
            media_type="application/zip",
            headers={"Content-Disposition": f'attachment; filename="{file_name()}"'},
        )

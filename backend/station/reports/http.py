"""Station HTTP routes for running and downloading reports."""

import asyncio
from collections.abc import Callable
from typing import Annotated, Any

from fastapi import APIRouter, Depends, Query
from fastapi.responses import Response

from station.core.wire import InputError
from station.reports.parse import _MEDIA, check_range
from station.reports.render import render_csv, render_html
from station.server.replies import Json, Reply


def reports_router(resolve: Callable[..., Any]) -> APIRouter:
    """Any signed-in user may run and read reports; definitions change with the project (engineers)."""
    router = APIRouter()

    def definition(context: Any, report_id: str) -> dict[str, Any]:
        report = next(
            (r for r in context.runtime.station.project.get("reports", []) if r["id"] == report_id),
            None,
        )
        if report is None:
            raise Reply(404, "Unknown report")
        return report

    @router.get("/api/reports")
    async def listing(context: Any = Depends(resolve)) -> Response:
        reports = context.runtime.reports
        return Json({"generated": reports.generated(), "next": reports.upcoming()})

    @router.get("/api/reports/run/{report_id}")
    async def run(
        report_id: str,
        start: Annotated[str, Query(alias="from")] = "",
        end: Annotated[str, Query(alias="to")] = "",
        format: str = "html",
        context: Any = Depends(resolve),
    ) -> Response:
        report = definition(context, report_id)
        if format not in _MEDIA:
            raise Reply(400, "Choose HTML or CSV")
        try:
            begin, until = check_range(
                *(
                    int(value) if value.isascii() and value.isdigit() else None
                    for value in (start, end)
                )
            )
        except InputError as error:
            raise Reply(400, str(error)) from None
        reports = context.runtime.reports
        result = await reports.build(report, begin, until)
        body = render_html(result, reports.zone) if format == "html" else render_csv(result)
        return Response(body, media_type=_MEDIA[format])

    @router.get("/api/reports/files/{name}")
    async def download(name: str, context: Any = Depends(resolve)) -> Response:
        try:
            path, media = context.runtime.reports.file(name)
        except LookupError:
            raise Reply(404, "Unknown report file") from None
        return Response(
            await asyncio.to_thread(path.read_bytes),
            media_type=media,
            headers={"Content-Disposition": f'attachment; filename="{name}"'},
        )

    return router

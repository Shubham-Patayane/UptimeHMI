"""Passes the tags projects share from one running station to the others, twice a second.

Only this server moves the values: the giving project says which projects may use a tag, and that is
checked at every delivery, so sharing ends the moment an engineer withdraws it.
"""

import asyncio
import contextlib
import logging
from typing import Any

import httpx
from fastapi import FastAPI, Request
from fastapi.responses import Response

from station.core import wire
from station.core.project import own_signals
from station.core.shared_tags import shared_with
from station.server.replies import Json, Reply
from station.server.sessions import Sessions, can_engineer
from station.server.worker_link import Entry

log = logging.getLogger("uptime_hmi")
DELIVER_SECONDS = 0.5


def _document(entry: Entry | None) -> dict[str, Any]:
    if entry is None:
        return {}
    return (entry.live["project"] if entry.worker and entry.live else entry.saved) or {}


class TagShare:
    def __init__(self, manager: Any) -> None:
        self._manager = manager
        self._task: asyncio.Task[None] | None = None
        # The last delivery per project; the server also passes it on to the PC that runs a project.
        self.delivered: dict[str, dict[str, Any]] = {}

    def start(self) -> None:
        self._task = asyncio.get_running_loop().create_task(self._run())

    async def stop(self) -> None:
        if self._task:
            self._task.cancel()
            with contextlib.suppress(asyncio.CancelledError):
                await self._task

    async def _run(self) -> None:
        while True:
            try:
                await self.deliver_once()
            except Exception:
                log.exception("Cannot pass on shared tags")
            await asyncio.sleep(DELIVER_SECONDS)

    async def deliver_once(self) -> None:
        entries: dict[str, Entry] = self._manager.entries
        wanted = {
            key: tags for key, entry in entries.items() if (tags := self._wanted(entry)) is not None
        }
        sources = {tag["project"] for tags in wanted.values() for tag in tags}
        found = await asyncio.gather(*(self._offer(entries.get(key)) for key in sources))
        offers = dict(zip(sources, found, strict=True))
        # Changed in place: others hold on to it.
        delivered = {
            key: {tag["id"]: self._item(key, tag, offers[tag["project"]]) for tag in tags}
            for key, tags in wanted.items()
        }
        self.delivered.clear()
        self.delivered.update(delivered)
        await asyncio.gather(
            *(self._hand_over(entries.get(key), items) for key, items in delivered.items())
        )

    @staticmethod
    def _wanted(entry: Entry) -> list[dict[str, Any]] | None:
        return _document(entry).get("sharedTags") or None

    @staticmethod
    async def _offer(entry: Entry | None) -> dict[str, Any] | None:
        """What a project shares right now, None when it does not run."""
        worker = entry.worker if entry else None
        if worker is None:
            return None
        try:
            response = await worker.http.get(
                "/internal/shared", headers=worker.headers(), timeout=2
            )
            response.raise_for_status()
            return response.json()
        except httpx.HTTPError, ValueError:
            return None

    def _item(
        self, project: str, tag: dict[str, Any], offer: dict[str, Any] | None
    ) -> dict[str, Any]:
        """The value for one tag of `project`, or why there is none."""
        entry = self._manager.entries.get(tag["project"])
        problem = None
        if entry is None:
            problem = "Project not found"
        elif tag["source"] not in shared_with(_document(entry).get("shares") or [], project):
            problem = "Not shared with this project"
        elif offer is None:
            problem = "Project is not running"
        elif tag["source"] not in offer:
            problem = "Waiting"
        if problem or offer is None:
            return {"value": None, "good": False, "status": problem, "sourceAt": None}
        return offer[tag["source"]]

    @staticmethod
    async def _hand_over(entry: Entry | None, items: dict[str, Any]) -> None:
        worker = entry.worker if entry else None
        if worker is None:
            return
        with contextlib.suppress(httpx.HTTPError):
            await worker.http.post(
                "/internal/shared",
                headers={**worker.headers(), "content-type": "application/json"},
                content=wire.dumps(items),
                timeout=2,
            )

    def offered_to(self, project: str) -> list[dict[str, Any]]:
        """The tags other projects share with this one, for the page that adds them."""
        found = []
        for key, entry in sorted(self._manager.entries.items()):
            document = _document(entry)
            allowed = shared_with(document.get("shares") or [], project)
            if key == project or not allowed:
                continue
            tags = [
                {name: tag[name] for name in ("id", "label", "unit", "type", "min", "max")}
                for tag in own_signals(document)
                if tag["id"] in allowed
            ]
            found.append({"id": key, "name": document["name"], "tags": tags})
        return found


def install_tag_share(app: FastAPI, manager: Any, sessions: Sessions) -> TagShare:
    """Register sharing on the projects server."""
    share = app.state.tag_share = TagShare(manager)

    @app.get("/api/shared-tags/{project}")
    async def offers(project: str, request: Request) -> Response:
        user = sessions.identify(request).user
        allowed = user.get("projects")
        if not can_engineer(user) or (allowed and project not in allowed):
            raise Reply(403, "Engineer access required")
        if project not in manager.entries:
            raise Reply(404, "Unknown project")
        others = [
            {"id": key, "name": _document(entry).get("name") or key}
            for key, entry in sorted(manager.entries.items())
            if key != project and (not allowed or key in allowed)
        ]
        return Json({"offers": share.offered_to(project), "projects": others})

    return share

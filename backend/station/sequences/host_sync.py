"""Keeps a client PC and its server in step: assignments down, run reports and activity up."""

import json
import logging
import sqlite3
from typing import TYPE_CHECKING, Any

from station.client.logger import LinkError
from station.core import wire
from station.sequences.hosted import Hosted

if TYPE_CHECKING:
    from station.sequences.host import SequenceHost

log = logging.getLogger("uptime_hmi")
SYNC_SECONDS = 1.0


class ServerSync:
    def __init__(self, host: SequenceHost) -> None:
        self._host = host
        self._upload_delay = 1.0
        self._upload_at = 0

    async def sync_once(self) -> float:
        """Report to the server and apply its answer. Returns the seconds until the next sync."""
        if not self._host.paired:
            self._host.server.update(state="unpaired", error=None)
            return SYNC_SECONDS
        try:
            reply = await self._host.ensure_link().sync(
                {
                    "projects": {
                        project: hosted.report() for project, hosted in self._host.hosted.items()
                    }
                }
            )
        except LinkError as error:
            self._host.server.update(
                state="denied" if error.denied else "offline", error=str(error)
            )
            return 5.0
        self._host.server.update(state="online", error=None, lastSync=wire.now())
        listed: dict[str, Any] = reply.get("projects") or {}
        changed = False
        for project in list(self._host.hosted):
            if project not in listed:
                self._release(self._host.hosted.pop(project))
                changed = True
        for project, item in listed.items():
            changed = self._apply(project, item) or changed
            self._host.hosted[project].ensure_links()
        if changed:
            self._host.save()
        return SYNC_SECONDS

    def _release(self, hosted: Hosted) -> None:
        """The server no longer lists this PC as the host (it confirmed the release)."""
        if hosted.runner.running:
            hosted.stop_run(self._host.name, "the server no longer lists this PC as the host")
        hosted.stop_links()
        hosted.log(
            self._host.name,
            "Released sequence host",
            "This PC no longer runs this project's sequences",
        )

    def _apply(self, project: str, item: dict[str, Any]) -> bool:
        hosted = self._host.hosted.get(project)
        if hosted is None:
            hosted = self._host.hosted[project] = self._host.new_hosted(project)
            hosted.log(
                self._host.name,
                "Became sequence host",
                "This PC now runs this project's sequences",
            )
        cache = hosted.cache
        before = json.dumps(cache, sort_keys=True)
        cache["version"] = item["version"]
        # A pending move only takes effect once released; until then this PC stops offering runs.
        cache["releasing"] = bool(item["pending"])
        if "program" in item:
            cache.update(
                name=item["name"],
                program=item["program"],
                opc=item["opc"],
                approved=item["approved"],
                takeover=item.get("takeover"),
                trusted=item.get("trusted") or [],
                modbus=item.get("modbus"),
                document=item.get("document") or cache.get("document"),
            )
            hosted.from_server = {key: item.get(key) for key in ("shared", "acks", "shelves")}
            self._host.keep_logins(hosted, item.get("logins") or {})
        stops = item.get("stops") or []
        for stop in stops:
            if stop["id"] in hosted.handled:
                continue
            hosted.handled.add(stop["id"])
            if hosted.runner.running and hosted.runner.run_id == stop["run"]:
                hosted.stop_run(stop["actor"], "from a panel, relayed by the server")
        hosted.handled &= {stop["id"] for stop in stops}
        return json.dumps(cache, sort_keys=True) != before

    async def upload_once(self) -> None:
        """Send unsent journal entries in order; retry with backoff while the server does not accept them."""
        if not self._host.paired or wire.now() < self._upload_at:
            return
        try:
            for project in self._host.journal.projects():
                entries = self._host.journal.unsent(project)
                if entries:
                    self._host.journal.confirm(
                        project, await self._host.ensure_link().journal(project, entries)
                    )
            self._upload_delay = 1.0
        except (LinkError, sqlite3.Error) as error:
            self._upload_at = wire.now() + int(self._upload_delay * 1000)
            self._upload_delay = min(30.0, self._upload_delay * 2)
            log.info("Sequence journal upload postponed: %s", error)

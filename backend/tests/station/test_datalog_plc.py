"""Logging straight from the PLC, also while the server is away."""

import time
from typing import Any

import pytest

from station.client.logger import (
    LinkError,
    LoggerService,
    PlcLink,
)
from station.client.logger import link as plc_link
from tests.station.conftest import wait_for
from tests.station.datalog_setup import AllowLink, ensure, settings


class FakeOpc:
    def vouch(self, certificates):
        self.trusted = certificates

    def __init__(self, endpoints):
        self.endpoints, self.poll_ms, self.source = endpoints, 1000, None
        self.read, self.values, self.stopped = 0, {}, False

    @property
    def quality(self):
        return {
            tag: {"status": "Good", "sourceAt": self.read, "good": True, "stale": False}
            for tag in self.values
        }

    @property
    def reads(self):
        return [(self.read, set(self.values))] if self.read else []

    @property
    def status(self):
        if self.read:
            return {"state": "online", "message": "Connected", "lastRead": self.read, "faults": {}}
        return {
            "state": "connecting",
            "message": "Opening session…",
            "lastRead": None,
            "faults": {},
        }

    def connect(self, source):
        self.source = source

    def update(self, source):
        self.source = source

    def tick(self):
        pass

    def stop(self):
        self.stopped = True

    async def shut_down(self):
        self.stopped = True


def test_plc_link_reads_the_plc_itself_and_rides_out_a_missing_server(monkeypatch):
    monkeypatch.setattr(plc_link, "SOURCE_SECONDS", 0.05)
    opc_source = {
        "endpoint": "opc.tcp://10.0.0.9:4840",
        "tags": [{"id": "ua_p", "node": "ns=2;s=P", "type": "number"}],
    }
    answer = {"opc": opc_source, "approved": False}
    plcs = []

    def source():
        if isinstance(answer, Exception):
            raise answer
        return answer

    def factory(endpoints):
        plcs.append(FakeOpc(endpoints))
        return plcs[-1]

    def problem():
        try:
            link.samples(0, 10, "")
        except LinkError as error:
            return str(error)
        return ""

    link = PlcLink(lambda: source(), factory, 10)
    try:
        wait_for(lambda: ensure("not approved" in problem()))
        answer["approved"] = True
        wait_for(lambda: ensure("Opening session" in problem()))
        [plc] = plcs
        assert plc.endpoints == [opc_source["endpoint"]] and plc.source == opc_source
        assert plc.poll_ms == 100, "the PLC is read at the logging rate"
        plc.read, plc.values = 1000, {"ua_p": 1.5}
        first = link.samples(0, 10, "")
        assert first["updates"] == [] and first["sources"]["opcState"] == "online"
        plc.read, plc.values = 2000, {"ua_p": 2.5}
        wait_for(lambda: ensure(link.samples(first["seq"], 10, first["epoch"])["updates"]))
        [latest] = link.samples(first["seq"], 10, first["epoch"])["updates"]
        assert latest["values"] == {"ua_p": 2.5} and latest["sources"] == {"ua_p": 2000}

        answer = LinkError("Cannot reach the UptimeHMI server")
        time.sleep(0.2)
        assert link.samples(first["seq"], 10, first["epoch"])[
            "updates"
        ], "logging goes on without the server"
        answer = LinkError("Logging access ended", denied=True)
        wait_for(lambda: ensure(plc.stopped))
        with pytest.raises(LinkError) as ended:
            link.samples(0, 10, "")
        assert ended.value.denied
    finally:
        link.close()


def test_the_plc_connection_is_cached_for_when_the_server_is_unreachable(tmp_path):
    origin = "https://10.0.0.5:4188"
    found = {"opc": {"endpoint": "opc.tcp://10.0.0.9:4840", "tags": []}, "approved": True}

    class SourceLink(AllowLink):
        answer: Any = found

        def source(self):
            if isinstance(self.answer, Exception):
                raise self.answer
            return self.answer

    link = SourceLink()
    service = LoggerService(tmp_path / "client", origin, link=lambda project, grant: link)
    link.client = service.client
    try:
        with pytest.raises(LinkError):
            link.answer = LinkError("Cannot reach the UptimeHMI server")
            service._plc_source("north", "grant")
        link.answer = found
        service.configure("north", settings(tmp_path, enabled=False, source="plc"), "grant")
        assert service._plc_source("north", "grant") == found
        link.answer = LinkError("Cannot reach the UptimeHMI server")
        assert service._plc_source("north", "grant") == found
        restarted = LoggerService(tmp_path / "client", origin, link=lambda project, grant: link)
        try:
            assert restarted._plc_source("north", "grant") == found, "the cache survives a restart"
        finally:
            restarted.stop()
        link.answer = LinkError("Logging access ended", denied=True)
        with pytest.raises(LinkError):
            service._plc_source("north", "grant")
        link.answer = found
        service.configure("north", settings(tmp_path, enabled=False, source="plc", rate=2), "grant")
        assert (
            service.settings["projects"][f"{origin} north"]["source"] == found
        ), "kept across settings saves"
    finally:
        service.stop()

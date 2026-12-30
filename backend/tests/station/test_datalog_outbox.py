"""The logger and its outbox through network and disk problems."""

from types import SimpleNamespace

from station.client import logger as client_logger
from station.client.logger import (
    LinkError,
    Outbox,
    ProjectLogger,
    Uploader,
    upload,
)
from station.datalog import (
    validate_config,
)
from tests.station.datalog_setup import settings, text, update

SOURCES = {"simulator": 2, "opc": None, "opcState": "off"}


class FakeLink:
    def __init__(self, responses):
        self.responses = list(responses)
        self.calls = []

    def samples(self, since, rate, epoch):
        self.calls.append((since, epoch))
        response = self.responses.pop(0)
        if isinstance(response, Exception):
            raise response
        return response

    def close(self):
        pass


def test_logger_rides_out_network_and_disk_problems_and_writes_once_the_folder_works(tmp_path):
    blocked = tmp_path / "blocked"
    blocked.write_text("not a folder")
    link = FakeLink(
        [
            LinkError("Cannot reach the UptimeHMI server"),
            {"epoch": "e1", "seq": 5, "now": 999, "updates": [], "sources": SOURCES},
            {
                "epoch": "e1",
                "seq": 6,
                "now": 2000,
                "updates": [update(6, 1500, {"level": 1}, {"level": 1450})],
                "sources": SOURCES,
            },
            {
                "epoch": "e1",
                "seq": 7,
                "now": 3000,
                "updates": [update(7, 2500, {"level": 2}, {"level": 2450})],
                "sources": SOURCES,
            },
        ]
    )
    logger = ProjectLogger(
        "line-1", validate_config(settings(blocked, tags=["level"])), lambda: link, None, "k"
    )
    logger.step()
    assert logger.status["state"] == "waiting"
    assert "reach" in logger.status["error"]
    logger.step()
    assert link.calls[-1] == (0, "")
    assert logger.status["state"] == "logging"
    logger.step()
    assert logger.status["state"] == "error"
    assert "Cannot write to" in logger.status["error"]
    blocked.unlink()
    logger.step()
    assert link.calls[-1] == (6, "e1")
    assert logger.status["state"] == "logging"
    assert logger.status["rows"] == 2
    assert logger.status["sources"] == SOURCES
    logger.stop()
    [csv] = blocked.glob("*.csv")
    assert text(csv).splitlines()[0] == "timestamp,level,level.quality,level.sourceAt"
    assert [line.split(",")[1] for line in text(csv).splitlines()[1:]] == ["1", "2"]


def test_outbox_sends_in_order_retries_with_backoff_and_confirms_only_acknowledged_rows(tmp_path):
    outbox = Outbox(tmp_path / "outbox.sqlite")
    config = validate_config(settings(tmp_path, sync=True))
    outbox.add("k", config, [(1000, [1, True])])
    outbox.add("k", config, [(2000, [2, False])])
    outbox.add("other", config, [(1, [1, 1])])

    class Link:
        fail = True

        def __init__(self):
            self.sent = []

        def plan(self, pending):
            if self.fail:
                raise LinkError("Cannot reach the UptimeHMI server")
            return {"every": 0, "request": 0}

        def upload(self, chunks):
            if self.fail:
                raise LinkError("Cannot reach the UptimeHMI server")
            self.sent.append(chunks)
            return chunks[0]["seq"]

        def close(self):
            pass

    link = Link()
    uploader = Uploader("k", outbox, lambda: link)
    assert uploader.step() == 1.0
    assert uploader.step() == 2.0
    assert uploader.status["state"] == "retrying"
    link.fail = False
    assert uploader.step() == 0.1
    assert [chunk["rows"] for chunk in link.sent[0]] == [[[1000, [1, True]]], [[2000, [2, False]]]]
    assert outbox.pending("k") == 1
    uploader.step()
    assert outbox.pending("k") == 0
    assert outbox.pending("other") == 1
    outbox.close()


def test_scheduled_sync_waits_for_its_slot_and_a_sync_request_sends_at_once(tmp_path, monkeypatch):
    clock = [1000.0]
    monkeypatch.setattr(upload, "time", SimpleNamespace(monotonic=lambda: clock[0]))
    outbox = Outbox(tmp_path / "outbox.sqlite")
    config = validate_config(settings(tmp_path, sync=True))

    class Link:
        def __init__(self):
            self.plans, self.sent = {"every": 60, "request": 0}, []

        def plan(self, pending):
            self.pending = pending
            return dict(self.plans)

        def upload(self, chunks):
            self.sent.append([chunk["rows"] for chunk in chunks])
            return chunks[-1]["seq"]

        def close(self):
            pass

    link = Link()
    uploader = Uploader("k", outbox, lambda: link)
    outbox.add("k", config, [(1000, [1, True])])
    assert uploader.step() == 0.1, "a new schedule sends what is queued once"
    assert uploader.step() == client_logger.PLAN_SECONDS
    assert uploader.status["state"] == "synced"
    outbox.add("k", config, [(2000, [2, False])])
    clock[0] += 20
    uploader.step()
    assert uploader.status["state"] == "scheduled"
    assert link.pending == 1, "the server learns how much is waiting"
    assert len(link.sent) == 1
    link.plans["request"] = 5
    clock[0] += client_logger.PLAN_SECONDS
    assert uploader.step() == 0.1, "Sync now sends at once"
    assert link.sent[-1] == [[[2000, [2, False]]]]
    uploader.step()
    outbox.add("k", config, [(3000, [3, True])])
    clock[0] += 30 * 60
    uploader.step()
    assert len(link.sent) == 2, "the same request is not served twice"
    clock[0] += 31 * 60
    uploader.step()
    assert len(link.sent) == 3, "the hourly slot came round"
    link.plans["every"] = 0
    outbox.add("k", config, [(4000, [4, True])])
    clock[0] += client_logger.PLAN_SECONDS
    uploader.step()
    assert len(link.sent) == 4, "continuous sync sends straight away"
    outbox.close()

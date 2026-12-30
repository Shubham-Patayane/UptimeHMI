"""How the projects ran over the last day, as the bars in the Control room show it."""

from itertools import pairwise

import pytest

from station.server.uptime_log import GAP_MS, KEPT_MS, SPAN_LIMIT, UptimeLog, seen_state, tidy
from station.storage.files import load_json
from station.storage.journal import Journal
from tests.station.conftest import wait_for
from tests.station.projects_setup import Host

PLC = {"name": "Mixer", "state": "online"}
RUNNING = {"state": "running", "plcs": [PLC], "alarms": {"count": 0, "label": ""}}
ALARM = {**RUNNING, "alarms": {"count": 2, "label": "Level high"}}
LOST = {**ALARM, "plcs": [PLC, {"name": "Tank", "state": "retrying"}]}
STOPPED = {"state": "stopped", "plcs": []}
STARTING = {"state": "starting", "plcs": []}


class Watched:
    """A log over one project whose status and time the test sets."""

    def __init__(self, file):
        self.file = file
        self.now = 1_000_000_000
        self.projects = {}
        self.open()

    def open(self):
        self.log = UptimeLog(self.file, lambda: self.projects, lambda: self.now)

    def see(self, status, seconds=0):
        self.now += seconds * 1000
        self.projects = {"line": status}
        self.log.observe()

    def states(self):
        return [
            (span["state"], (span["to"] - span["from"]) // 1000) for span in self.log.spans("line")
        ]


@pytest.fixture
def watched(tmp_path):
    return Watched(tmp_path / ".uptime.json")


@pytest.mark.parametrize(
    ("status", "seen"),
    [
        (RUNNING, ("ok", "")),
        (ALARM, ("alarm", "Level high")),
        (LOST, ("lost", "Tank")),
        (STOPPED, ("stopped", "")),
        ({**STOPPED, "state": "stopping"}, ("stopped", "")),
        ({**STOPPED, "state": "error"}, ("error", "")),
        (STARTING, None),
        ({**ALARM, "plcs": [{"name": "Tank", "state": "connecting"}]}, None),
    ],
)
def test_the_state_of_a_project(status, seen):
    assert seen_state(status) == seen


def test_a_state_goes_on_until_another_one_is_seen(watched):
    watched.see(RUNNING)
    for _ in range(3):
        watched.see(RUNNING, 2)
    watched.see(LOST, 2)
    watched.see(LOST, 2)
    assert watched.states() == [("ok", 8), ("lost", 2)]
    assert watched.log.spans("line")[1]["note"] == "Tank"


def test_a_project_that_starts_keeps_its_state_until_it_runs(watched):
    watched.see(STARTING)
    assert watched.states() == []
    watched.see(STOPPED, 2)
    watched.see(STARTING, 2)
    watched.see(RUNNING, 2)
    assert watched.states() == [("stopped", 4), ("ok", 0)]


def test_time_nobody_watched_is_a_gap(watched):
    watched.see(RUNNING)
    watched.see(RUNNING, 2)
    watched.log.save()
    watched.now += GAP_MS + 3_600_000
    watched.open()
    watched.see(STARTING)
    watched.see(RUNNING, 2)
    first, second = watched.log.spans("line")
    assert first["to"] - first["from"] == 2000
    assert second["from"] == second["to"] == watched.now


def test_a_clock_set_back_leaves_nothing_in_the_future(watched):
    watched.see(RUNNING)
    watched.see(LOST, 10)
    watched.see(LOST, -5)
    spans = watched.log.spans("line")
    assert spans[-1]["to"] == watched.now
    assert all(span["from"] <= span["to"] <= watched.now for span in spans)


def test_a_day_is_kept_and_the_current_state_keeps_its_start(watched):
    watched.see(STOPPED)
    watched.see(RUNNING, 2)
    began = watched.now
    for _ in range(KEPT_MS // 10_000 + 10):
        watched.see(RUNNING, 10)
    [span] = watched.log.spans("line")
    assert span["from"] == began and span["to"] == watched.now


def test_a_restless_project_loses_its_shortest_spans_only():
    spans, at = [], 0
    for index in range(SPAN_LIMIT + 60):
        long = index % 3 == 0
        spans.append(
            {"from": at, "to": at + (900 if long else 10), "state": "ok" if long else "alarm"}
        )
        at = spans[-1]["to"]
    tidy(spans, at)
    assert len(spans) <= SPAN_LIMIT
    assert spans[0]["from"] == 0 and spans[-1]["to"] == at
    assert all(a["to"] == b["from"] for a, b in pairwise(spans))


def test_a_broken_file_is_ignored(watched):
    good = {"from": 1, "to": 2, "state": "ok", "note": ""}
    watched.file.write_text(
        '{"line": [7, {"from": 3, "to": 1}, {"from": 1, "to": 2, "state": "ok", "note": ""}],'
        ' "other": 4}',
        encoding="utf-8",
    )
    watched.open()
    assert watched.log.spans("line") == [good]
    assert watched.log.spans("other") == []
    watched.file.write_text("{", encoding="utf-8")
    watched.open()
    assert watched.log.spans("line") == []


def test_a_project_that_is_gone_is_forgotten(watched):
    watched.see(RUNNING)
    watched.projects = {}
    watched.log.observe()
    assert load_json(watched.file) == {}


def test_the_projects_page_gets_the_bar_alarms_and_a_picture(tmp_path):
    host = Host(tmp_path / "projects")
    try:
        assert host.manage("create", "line", "Line A").status_code == 200

        def seen(state):
            [line] = host.list()
            assert [span["state"] for span in line["uptime"]][-1:] == [state]
            return line

        wait_for(lambda: seen("ok"), 15)
        assert seen("ok")["alarms"] == {"count": 0, "label": ""}
        picture = host.get("/projects/line/api/snapshot").json()
        assert picture["config"]["project"]["name"] == "Line A"
        assert "level" in picture["feed"]["values"]
        assert picture["alarms"] == [] and isinstance(picture["history"], list)

        # The answer to an action holds the bar too, so it does not blink on the page.
        assert host.manage("stop", "line").json()["uptime"]
        wait_for(lambda: seen("stopped"), 15)
        assert host.get("/projects/line/api/snapshot").status_code == 409
        body = {"action": "delete", "id": "line", "confirm": "delete/Line A"}
        assert host.post("/api/projects", body).status_code == 200
        assert load_json(host.manager.directory / ".uptime.json") == {}
    finally:
        host.close()


def test_the_active_alarms_are_counted_and_the_newest_is_named(tmp_path):
    journal = Journal(str(tmp_path / "station.sqlite"))
    try:
        rules = [
            {
                "id": name,
                "label": name,
                "tag": "ua_level",
                "severity": "warning",
                "enabled": True,
                "kind": "high",
                "threshold": 50,
                "hysteresis": 1,
            }
            for name in ("first", "second")
        ]
        assert journal.active_alarms() == {"count": 0, "label": ""}
        journal.sample({"ua_level": 90}, rules)
        assert journal.active_alarms() == {"count": 2, "label": "second"}
        journal.sample({"ua_level": 10}, rules)
        assert journal.active_alarms()["count"] == 0
    finally:
        journal.close()

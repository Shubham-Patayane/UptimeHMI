"""Tags that projects of one server share with each other."""

import copy

import pytest

from station.core.project import parse_project
from station.core.shared_tags import shared_with
from station.core.wire import InputError
from station.runtime.shared_values import SharedInbox
from tests.station.conftest import wait_for
from tests.station.projects_setup import Host

TAKEN = {
    "id": "sh_line1_level",
    "label": "Line 1 level",
    "unit": "%",
    "type": "number",
    "min": 0,
    "max": 100,
    "project": "line-1",
    "source": "level",
}


@pytest.fixture
def host(tmp_path):
    served = Host(tmp_path)
    try:
        for name in ("line-1", "line-2"):
            assert served.manage("create", name, name.title()).status_code == 200
        yield served
    finally:
        served.close()


def until(check):
    def holds():
        assert check()

    wait_for(holds)


def save(host, name, **fields):
    """Publish a change to a project; None removes a field."""
    with_config = host.connect(name)
    config = with_config.read("config")
    with_config.close()
    project = {**copy.deepcopy(config["project"]), **fields}
    project = {key: value for key, value in project.items() if value is not None}
    body = {"kind": "save", "revision": config["revision"], "project": project}
    answer = host.command(name, body)
    assert answer.status_code == 200, answer.text


def feed(host, name):
    stream = host.connect(name)
    try:
        return stream.read("feed")
    finally:
        stream.close()


def mark(host, name="line-2", tag="sh_line1_level"):
    return (feed(host, name).get("quality") or {}).get(tag, {}).get("status")


def offers(host, name):
    found = host.get(f"/api/shared-tags/{name}").json()["offers"]
    return [(offer["id"], [tag["id"] for tag in offer["tags"]]) for offer in found]


def test_a_shared_value_reaches_the_other_project_until_sharing_ends(host):
    save(host, "line-1", shares=[{"tag": "level", "with": ["line-2"]}])
    until(lambda: offers(host, "line-2") == [("line-1", ["level"])])
    assert offers(host, "line-1") == []

    calculated = {
        "id": "calc_half",
        "label": "Half",
        "unit": "%",
        "type": "number",
        "min": 0,
        "max": 100,
        "expression": "sh_line1_level / 2",
    }
    save(host, "line-2", sharedTags=[TAKEN], virtualTags=[calculated])
    until(lambda: "sh_line1_level" in feed(host, "line-2")["values"])
    until(lambda: "calc_half" in feed(host, "line-2")["values"])
    values = feed(host, "line-2")["values"]
    assert values["calc_half"] == pytest.approx(values["sh_line1_level"] / 2)

    save(host, "line-1", shares=None)
    until(lambda: mark(host) == "Not shared with this project")
    assert "sh_line1_level" not in feed(host, "line-2")["values"]


def test_a_stopped_project_gives_no_value(host):
    save(host, "line-1", shares=[{"tag": "level", "with": "all"}])
    save(host, "line-2", sharedTags=[TAKEN])
    until(lambda: mark(host) == "Good")
    assert host.manage("stop", "line-1").status_code == 200
    until(lambda: mark(host) == "Project is not running")
    assert "sh_line1_level" not in feed(host, "line-2")["values"]


def test_a_shared_tag_cannot_be_written_or_shared_on(host):
    save(host, "line-1", shares=[{"tag": "level", "with": "all"}])
    save(host, "line-2", sharedTags=[TAKEN], shares=[{"tag": TAKEN["id"], "with": "all"}])
    until(lambda: TAKEN["id"] in feed(host, "line-2")["values"])
    value = feed(host, "line-2")["values"][TAKEN["id"]]
    write = {"kind": "write", "id": TAKEN["id"], "value": 1, "expected": value}
    assert host.command("line-2", write).status_code == 400
    assert offers(host, "line-1") == []


def test_old_values_are_not_used(monkeypatch):
    now = [100.0]
    monkeypatch.setattr("station.runtime.shared_values.time.monotonic", lambda: now[0])
    inbox = SharedInbox()
    assert inbox.values([TAKEN]) == {}
    good = {"value": 40, "good": True, "status": "Good", "sourceAt": 1}
    inbox.receive({TAKEN["id"]: good})
    assert inbox.values([TAKEN]) == {TAKEN["id"]: 40}
    now[0] += 5
    assert inbox.values([TAKEN]) == {}
    assert inbox.quality([TAKEN])[TAKEN["id"]]["status"] == "Server not reached"
    inbox.receive({TAKEN["id"]: {**good, "value": True}})
    assert inbox.values([TAKEN]) == {}, "a value of another type is not used"


@pytest.mark.parametrize(
    "fields",
    [
        {"sharedTags": [{**TAKEN, "id": "level"}]},
        {"sharedTags": [{**TAKEN, "project": 5}]},
        {"sharedTags": [{**TAKEN, "project": "../x"}]},
        {"sharedTags": [{**TAKEN, "source": "sh_other"}]},
        {"sharedTags": [{**TAKEN, "min": 5, "max": 5}]},
        {"sharedTags": [TAKEN, TAKEN]},
        {"shares": [{"tag": "level", "with": []}]},
        {"shares": [{"tag": "level", "with": [None]}]},
        {"shares": [{"tag": "level", "with": "all"}, {"tag": "level", "with": "all"}]},
    ],
)
def test_wrong_entries_are_refused(host, fields):
    project = host.manager.entries["line-1"].saved
    with pytest.raises(InputError):
        parse_project({**project, **fields})


def test_a_share_ends_with_its_tag(host):
    project = host.manager.entries["line-1"].saved
    shares = [{"tag": "ua_gone", "with": "all"}, {"tag": "level", "with": ["b", "b"]}]
    parsed = parse_project({**project, "shares": shares})
    assert parsed["shares"] == [{"tag": "level", "with": ["b"]}]
    assert shared_with(parsed["shares"], "b") == {"level"}
    assert shared_with(parsed["shares"], "c") == set()
    assert "shares" not in parse_project(project)

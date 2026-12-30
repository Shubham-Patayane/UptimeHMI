"""A project kept in a folder of its own, for version control."""

import copy
import json

import pytest

from station.server.config import accounts_from
from tests.station.conftest import cookie_of, equal
from tests.station.conftest import wait_for as _wait_for
from tests.station.projects_setup import Host

WIDGET = {"id": "lamp", "title": "Lamp", "description": "", "entry": "widget.js"}


@pytest.fixture
def host(tmp_path):
    host = Host(tmp_path / "data" / "projects")
    try:
        yield host
    finally:
        host.close()


def wait_for(check, timeout=15):
    """The server compares the folder every two seconds."""
    _wait_for(check, timeout=timeout)


def _folder(host, project="line", body=None):
    path = f"/api/project-folder/{project}"
    return host.post(path, body) if body else host.get(path)


def _state(host, wanted, project="line"):
    def check():
        shown = _folder(host, project).json()
        assert shown["state"] == wanted, shown

    wait_for(check, timeout=15)
    return _folder(host, project).json()


def _published(host, project="line"):
    client = host.connect(project)
    try:
        return client.read("config")
    finally:
        client.close()


def _rename(host, name, project="line"):
    config = _published(host, project)
    changed = {**config["project"], "name": name}
    body = {"kind": "save", "revision": config["revision"], "project": changed}
    assert host.command(project, body).status_code == 200


def _edit(folder, name):
    file = folder / "project.json"
    project = json.loads(file.read_text(encoding="utf-8"))
    # As Git leaves it on a Windows PC, with its own line ends.
    text = json.dumps({**project, "name": name}, indent=2, ensure_ascii=False)
    file.write_bytes(text.replace("\n", "\r\n").encode())


def _set(host, folder, project="line"):
    answer = _folder(host, project, {"action": "set", "folder": str(folder)})
    assert answer.status_code == 200, answer.text
    return answer.json()


def _name_in(folder):
    return json.loads((folder / "project.json").read_text(encoding="utf-8"))["name"]


def test_saves_go_to_the_folder_and_a_pulled_change_waits_for_a_person(host, tmp_path):
    folder = tmp_path / "repo"
    folder.mkdir()
    (folder / "README.md").write_text("Ours")
    other = folder / "widgets" / "theirs" / "code.js"
    other.parent.mkdir(parents=True)
    other.write_text("keep me")
    assert host.manage("create", "line", "Line 1").status_code == 200
    assert _set(host, folder)["state"] == "saved"
    text = (folder / "project.json").read_text(encoding="utf-8")
    assert _name_in(folder) == "Line 1" and text.count("\n") > 50

    _rename(host, "Line 2")
    wait_for(lambda: equal(_name_in(folder), "Line 2"))
    _state(host, "saved")

    _edit(folder, "Pulled")
    assert _state(host, "changed")["both"] is False
    assert _published(host)["project"]["name"] == "Line 2"
    assert _folder(host, body={"action": "load"}).json()["state"] == "saved"
    assert _published(host)["project"]["name"] == "Pulled"

    # Both sides changed: the app never overwrites the folder by itself.
    _edit(folder, "Theirs")
    _state(host, "changed")
    _rename(host, "Mine")
    wait_for(lambda: equal(_folder(host).json()["both"], True))
    assert _name_in(folder) == "Theirs"
    assert _folder(host, body={"action": "keep"}).json()["state"] == "saved"
    assert _name_in(folder) == "Mine"
    assert other.read_text() == "keep me" and (folder / "README.md").read_text() == "Ours"

    client = host.connect("line")
    text = json.dumps(client.read("events")["entries"])
    client.close()
    assert "Set project folder" in text and "Loaded project folder" in text

    assert _folder(host, body={"action": "remove"}).json()["folder"] is None
    _rename(host, "Alone")
    assert _name_in(folder) == "Mine"


def test_an_unusable_file_is_explained_and_left_alone(host, tmp_path):
    folder = tmp_path / "repo"
    assert host.manage("create", "line", "Line 1").status_code == 200
    _set(host, folder)
    good = (folder / "project.json").read_bytes()
    (folder / "project.json").write_text("{\n<<<<<<< HEAD\n")
    assert "Git merge" in _state(host, "unusable")["message"]
    assert _folder(host, body={"action": "load"}).status_code == 400
    _rename(host, "Line 2")
    assert (folder / "project.json").read_text().startswith("{\n<<<<<<<")
    (folder / "project.json").unlink()
    wait_for(lambda: equal("no longer" in _folder(host).json()["message"], True))
    (folder / "project.json").write_bytes(good)
    # The file is as the app left it, so the later save may follow.
    _state(host, "saved")
    assert _name_in(folder) == "Line 2"


def test_start_loads_the_folder_and_a_running_sequence_is_not_disturbed(host, tmp_path):
    folder = tmp_path / "repo"
    assert host.manage("create", "line", "Line 1").status_code == 200
    _set(host, folder)
    assert host.manage("stop", "line").status_code == 200
    wait_for(lambda: equal(host.list()[0]["state"], "stopped"))
    _edit(folder, "Pulled")
    _state(host, "changed")
    started = host.manage("start", "line")
    assert started.json()["name"] == "Pulled"
    _state(host, "saved")

    config = _published(host)
    start = {"kind": "start", "revision": config["revision"]}
    assert host.command("line", start).status_code == 200
    try:
        _edit(folder, "Mid run")
        refused = _folder(host, body={"action": "load"})
        assert refused.status_code == 400 and "Stop the sequence" in refused.text
        assert _published(host)["project"]["name"] == "Pulled"
    finally:
        assert host.command("line", {"kind": "stop"}).status_code == 200


def test_widgets_travel_with_the_project_into_a_new_one(host, tmp_path):
    folder, copied = tmp_path / "repo", tmp_path / "clone"
    assert host.manage("create", "line", "Line 1").status_code == 200
    _set(host, folder)
    files = {"manifest.json": json.dumps(WIDGET), "widget.js": "// lamp"}
    installed = host.post("/projects/line/api/custom-widgets", {"files": files})
    assert installed.status_code == 200, installed.text
    script = folder / "widgets" / "lamp" / "widget.js"
    wait_for(lambda: equal(script.is_file(), True))
    _state(host, "saved")

    copied.mkdir()
    (copied / "widgets" / "lamp").mkdir(parents=True)
    for name in ("project.json", "widgets/lamp/widget.js", "widgets/lamp/manifest.json"):
        (copied / name).write_bytes((folder / name).read_bytes())
    body = {"action": "create", "id": "second", "name": "Ignored", "folder": str(copied)}
    answer = host.post("/api/projects", body)
    assert answer.status_code == 200 and answer.json()["name"] == "Line 1", answer.text
    listed = host.get("/projects/second/api/custom-widgets").json()
    assert [item["id"] for item in listed] == ["lamp"]
    _state(host, "saved", "second")

    # Removed by someone else: it goes from the project too, once the folder is loaded.
    for file in (copied / "widgets" / "lamp").iterdir():
        file.unlink()
    _state(host, "changed", "second")
    assert _folder(host, "second", {"action": "load"}).status_code == 200
    assert host.get("/projects/second/api/custom-widgets").json() == []


def test_only_a_sensible_folder_is_accepted(host, tmp_path):
    for project in ("line", "other"):
        assert host.manage("create", project, project).status_code == 200
    taken, file = tmp_path / "taken", tmp_path / "file.txt"
    file.write_text("x")
    _set(host, taken, "other")
    broken = tmp_path / "broken"
    broken.mkdir()
    (broken / "project.json").write_text('{"name": "npm"}')
    for path, reason in (
        ("relative/folder", "full path"),
        (str(tmp_path / "data" / "projects" / "line"), "outside"),
        (str(tmp_path), "outside"),
        (str(tmp_path / "no" / "such"), "cannot find"),
        (str(file), "This is a file"),
        (str(taken), "already uses"),
        ("", "full path"),
        (7, "full path"),
    ):
        answer = _folder(host, body={"action": "set", "folder": path})
        assert answer.status_code == 400 and reason in answer.text, (path, answer.text)
    # Somebody else's project.json is never replaced without being asked.
    assert _set(host, broken)["state"] == "unusable"
    assert (broken / "project.json").read_text() == '{"name": "npm"}'
    body = {"action": "create", "id": "third", "name": "Third", "folder": str(broken)}
    assert host.post("/api/projects", body).status_code == 400
    assert not any(item["id"] == "third" for item in host.list())


def test_the_folder_is_remembered_after_a_server_restart_and_waits_there(tmp_path):
    data, folder = tmp_path / "data" / "projects", tmp_path / "repo"
    host = Host(data)
    try:
        assert host.manage("create", "line", "Line 1").status_code == 200
        _set(host, folder)
    finally:
        host.close()
    _edit(folder, "Pulled")
    host = Host(data)
    try:
        # The project came back without anyone at the PC, so nobody chose the new version yet.
        assert _state(host, "changed")["folder"] == str(folder.resolve())
        assert host.list()[0]["name"] == "Line 1"
    finally:
        host.close()


def test_only_an_admin_chooses_the_folder(tmp_path):
    secret = "a long enough password"
    accounts = {
        name: {"password": secret, "role": role}
        for name, role in (("boss", "admin"), ("eng", "engineer"), ("op", "operator"))
    }
    host = Host(tmp_path / "data" / "projects", accounts=accounts_from(json.dumps(accounts)))
    try:
        cookies = {
            name: cookie_of(host.post("/api/login", {"name": name, "password": secret}))
            for name in accounts
        }
        assert host.manage("create", "line", "Line 1", cookies["boss"]).status_code == 200
        path, folder = "/api/project-folder/line", tmp_path / "repo"
        body = {"action": "set", "folder": str(folder)}
        assert host.post(path, body, cookies["eng"]).status_code == 403
        assert host.post(path, body, cookies["boss"]).status_code == 200
        assert host.get(path, cookies["eng"]).json()["state"] == "saved"
        assert host.get(path, cookies["op"]).status_code == 403
        assert host.get(path).status_code == 401
        new = {"action": "create", "id": "x", "name": "X", "folder": str(tmp_path / "x")}
        assert host.post("/api/projects", new, cookies["eng"]).status_code == 403

        # A script switched on in the file needs an admin, exactly as in the app.
        file = folder / "project.json"
        project = json.loads(file.read_text(encoding="utf-8"))
        armed = copy.deepcopy(project)
        armed["scripts"] = [
            {
                "id": "s1",
                "name": "Night",
                "enabled": True,
                "trigger": {"kind": "interval", "seconds": 60},
                "condition": "",
                "actions": [{"kind": "write", "tag": "speed", "expression": "10"}],
            }
        ]
        file.write_text(json.dumps(armed), encoding="utf-8")
        refused = host.post(path, {"action": "load"}, cookies["eng"])
        assert refused.status_code == 400 and "Admin" in refused.text, refused.text
    finally:
        host.close()

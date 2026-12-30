"""The sign-in log: what it holds, how it grows, and who may see it."""

import json

import pytest

from station.server import signin_log
from station.server.config import accounts_from
from station.server.projects import create_projects_app
from station.server.signin_log import SignInLog
from tests.station.conftest import Served, cookie_of

PASSWORD = "a-long-enough-password"


def names(book):
    return [item["name"] for item in book.files()]


def test_the_newest_file_is_continued_until_it_is_full(tmp_path):
    book = SignInLog(tmp_path / "log", 300)
    assert book.files() == []
    book.add("signed-in", user="ada")
    again = SignInLog(tmp_path / "log", 300)
    again.add("signed-out", user="ada")
    [name] = names(again)
    assert name == "sign-ins-0001.jsonl"
    assert [entry["event"] for entry in again.latest(name)] == ["signed-out", "signed-in"]
    for _ in range(10):
        again.add("signed-in", user="eve")
    assert len(names(again)) > 2 and names(again)[-1] == name
    assert all(item["size"] <= 300 for item in again.files())
    lines = [
        json.loads(line)
        for path in sorted((tmp_path / "log").iterdir())
        for line in path.read_text(encoding="utf-8").splitlines()
    ]
    assert len(lines) == 12


def test_a_line_cut_off_by_a_power_failure_costs_only_itself(tmp_path):
    book = SignInLog(tmp_path)
    book.add("signed-in", user="ada")
    path = tmp_path / names(book)[0]
    path.write_bytes(path.read_bytes() + b'{"at": "20')
    book.add("signed-in", user="Zoë")
    assert [entry["user"] for entry in book.latest(path.name)] == ["Zoë", "ada"]


def test_a_full_disk_does_not_keep_people_out(tmp_path):
    (tmp_path / "log").write_text("a file where the folder should be", encoding="utf-8")
    SignInLog(tmp_path / "log").add("signed-in", user="ada")


@pytest.fixture
def host(tmp_path):
    users = {
        name: {"role": role, "password": PASSWORD}
        for name, role in (("ada", "admin"), ("eve", "engineer"), ("olga", "operator"))
    }
    app = create_projects_app(tmp_path / "projects", accounts=accounts_from(json.dumps(users)))
    served = Served(app)
    yield served
    served.close()


def sign_in(host, name, password=PASSWORD):
    return host.post("/api/login", {"name": name, "password": password})


def test_sign_ins_refusals_and_sign_outs_are_logged(host, tmp_path):
    eve = cookie_of(sign_in(host, "eve"))
    host.post("/api/logout", {}, eve)
    ada = cookie_of(sign_in(host, "ada"))
    assert sign_in(host, "olga", "wrong").status_code == 401
    shown = host.get("/api/sign-ins", ada).json()
    seen = [(entry["event"], entry["user"], entry["role"]) for entry in shown["entries"]]
    assert seen == [
        ("refused", "olga", "operator"),
        ("signed-in", "ada", "admin"),
        ("signed-out", "eve", "engineer"),
        ("signed-in", "eve", "engineer"),
    ]
    assert all(entry["address"] == "127.0.0.1" and entry["at"] for entry in shown["entries"])
    [file] = (tmp_path / "sign-ins").iterdir()
    text = file.read_text(encoding="utf-8")
    assert "wrong" not in text and PASSWORD not in text


def test_a_password_typed_as_the_name_is_not_kept(host, tmp_path):
    assert sign_in(host, "my-secret-password").status_code == 401
    [file] = (tmp_path / "sign-ins").iterdir()
    entry = json.loads(file.read_text(encoding="utf-8"))
    assert entry["event"] == "refused" and entry["user"] is None


def test_only_admins_read_and_delete_and_a_deletion_leaves_a_trace(host):
    ada, eve, olga = (cookie_of(sign_in(host, name)) for name in ("ada", "eve", "olga"))
    name = host.get("/api/sign-ins", ada).json()["file"]
    path = f"/api/sign-ins/{name}"

    def delete(cookie):
        return host.http.delete(path, headers={"origin": host.origin, "cookie": cookie})

    for cookie, status in ((eve, 403), (olga, 403), ("", 401)):
        assert host.get("/api/sign-ins", cookie).status_code == status
        assert host.get(path, cookie).status_code == status
        assert delete(cookie).status_code == status
    assert len(host.get(path, ada).text.splitlines()) == 3
    for wrong in ("sign-ins-9999.jsonl", "accounts.json", "..%2Faccounts.json"):
        assert host.get(f"/api/sign-ins/{wrong}", ada).status_code == 404

    left = delete(ada).json()
    assert [item["name"] for item in left["files"]] == ["sign-ins-0002.jsonl"]
    [entry] = left["entries"]
    assert (entry["event"], entry["user"], entry["file"]) == ("log-deleted", "ada", name)


def test_without_users_nobody_reads_an_old_log(tmp_path):
    served = Served(create_projects_app(tmp_path / "projects"))
    try:
        assert served.get("/api/sign-ins").status_code == 403
    finally:
        served.close()


def test_a_file_holds_five_megabytes():
    assert signin_log.FILE_BYTES == 5 * 1024 * 1024

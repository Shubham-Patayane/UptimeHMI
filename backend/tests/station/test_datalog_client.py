"""The client app's side of logging: its loopback API and its own files."""

import json

import httpx
import pytest

from station.client.logger import (
    LinkError,
    LoggerService,
)
from tests.station.conftest import wait_for
from tests.station.datalog_setup import (
    AllowLink,
    Host,
    create_logged_projects,
    ensure,
    settings,
    text,
)


def test_logging_stays_on_the_client_and_reaches_the_server_only_with_sync(tmp_path):
    host = Host(tmp_path / "projects")
    service = None
    try:
        create_logged_projects(host)
        op = host.login("op")
        service = LoggerService(tmp_path / "client", host.origin)
        logs = tmp_path / "logs"
        # One file a day: with shorter files the test can run across the start of a new one.
        local = settings(
            logs, tags=["level", "flow"], rate=2, formats=["csv", "sqlite"], rotation=1440
        )
        status = service.configure(
            "north", local, host.grant(op, client=service.client).json()["token"]
        )
        assert status["client"] == service.client
        assert status["config"]["rate"] == 2
        wait_for(lambda: ensure(service.status("north")["rows"] >= 3), timeout=20)
        files = list(logs.glob("north_*.csv"))
        assert len(files) == 1, (files, service.status("north")["error"])
        assert text(files[0]).splitlines()[0] == (
            "timestamp,level,flow,level.quality,flow.quality,level.sourceAt,flow.sourceAt"
        )
        assert (logs / "north.sqlite").is_file()
        archive = tmp_path / "projects" / "north" / "datalog"
        assert not archive.exists()
        assert service.status("north")["sync"] is None

        service.configure(
            "north", {**local, "sync": True}, host.grant(op, client=service.client).json()["token"]
        )
        folder = archive / service.client
        wait_for(
            lambda: ensure(any(folder.glob("north_*.csv")) and (folder / "north.sqlite").is_file()),
            timeout=20,
        )
        assert text(next(folder.glob("north_*.csv"))).splitlines()[0] == (
            "timestamp,level,flow,level.quality,flow.quality,level.sourceAt,flow.sourceAt"
        )
        wait_for(
            lambda: ensure(service.status("north")["sync"]["state"] in ("synced", "syncing")),
            timeout=10,
        )

        service.configure(
            "north", {**local, "sync": False}, host.grant(op, client=service.client).json()["token"]
        )
        assert service.outbox.pending(f"{host.origin} north") == 0
        state = json.loads((folder / "state.json").read_text())["seq"]
        rows = service.status("north")["rows"]
        wait_for(lambda: ensure(service.status("north")["rows"] > rows + 2), timeout=20)
        assert json.loads((folder / "state.json").read_text())["seq"] == state

        with pytest.raises(LinkError):
            service.configure(
                "north", local, host.grant(host.login("admin"), client="other-pc").json()["token"]
            )
    finally:
        if service:
            service.stop()
        host.close()


def test_loopback_api_needs_the_launch_token_the_server_origin_and_a_loopback_host(tmp_path):
    origin = "https://10.0.0.5:4188"
    link = AllowLink()
    service = LoggerService(tmp_path / "client", origin, link=lambda project, grant: link)
    link.client = service.client
    port = service.start()
    base = f"http://127.0.0.1:{port}"
    good = {"authorization": f"Bearer {service.token}", "origin": origin}
    try:
        status = httpx.get(f"{base}/status?project=north", headers=good)
        assert status.status_code == 200
        assert status.headers["access-control-allow-origin"] == origin
        assert status.json()["client"] == service.client
        assert status.json()["config"] is None
        assert (
            httpx.get(f"{base}/status?project=north", headers={"origin": origin}).status_code == 401
        )
        assert (
            httpx.get(
                f"{base}/status?project=north", headers={**good, "origin": "https://evil.example"}
            ).status_code
            == 403
        )
        assert (
            httpx.get(
                f"{base}/status?project=north", headers={**good, "host": f"localhost:{port}"}
            ).status_code
            == 403
        )
        preflight = httpx.options(
            f"{base}/config?project=north",
            headers={
                "origin": origin,
                "access-control-request-method": "PUT",
                "access-control-request-private-network": "true",
            },
        )
        assert preflight.status_code == 204
        assert preflight.headers["access-control-allow-private-network"] == "true"
        assert "authorization" in preflight.headers["access-control-allow-headers"]

        def put(config, grant="granted"):
            return httpx.put(
                f"{base}/config?project=north",
                json={"config": config, "grant": grant},
                headers=good,
            )

        assert (
            put(settings(tmp_path / "logs", rate=4)).json()
            == "Choose a sample rate of 1, 2, 5 or 10 Hz"
        )
        blocker = tmp_path / "blocker"
        blocker.write_text("x")
        refused = put(settings(blocker / "logs"))
        assert refused.status_code == 400
        assert "Cannot write to" in refused.json()
        link.denied = True
        assert put(settings(tmp_path / "logs")).status_code == 403
        assert put(settings(tmp_path / "logs"), grant="").status_code == 403
        assert httpx.get(f"{base}/status?project=north", headers=good).json()["config"] is None
        link.denied = False
        saved = put(settings(tmp_path / "logs"))
        assert saved.status_code == 200
        assert saved.json()["config"]["directory"] == str(tmp_path / "logs")
        wait_for(lambda: ensure(service.status("north")["state"] == "waiting"))
    finally:
        service.stop()
    resumed = LoggerService(tmp_path / "client", origin, link=lambda project, grant: link)
    try:
        resumed.start()
        assert resumed.client == service.client
        assert list(resumed.loggers) == [f"{origin} north"]
    finally:
        resumed.stop()

from pathlib import Path

from station.runtime.app import create_station_app
from station.server.projects import create_projects_app
from tests.station.conftest import serve

DIST = Path(__file__).resolve().parents[3] / "frontend" / "apps" / "hmi" / "dist" / "index.html"


def _client(response, home):
    if DIST.is_file():
        assert response.status_code == 200
        assert response.headers["content-type"].startswith("text/html")
        assert response.text == home.text
    else:
        assert response.status_code == home.status_code
        assert response.json() == home.json()


def test_station_serves_panel_and_designer_routes():
    with serve(create_station_app(":memory:")) as host:
        home = host.get("/")
        _client(host.get("/panel"), home)
        _client(host.get("/designer"), home)
        missing = host.get("/not-a-panel")
        assert missing.status_code == 404


def test_projects_serves_panel_and_designer_routes(tmp_path):
    with serve(create_projects_app(tmp_path / "projects")) as host:
        listing = host.get("/projects")
        _client(host.get("/projects/north/"), listing)
        _client(host.get("/projects/north/panel"), listing)
        _client(host.get("/projects/north/designer"), listing)
        assert host.get("/projects/BAD ID/").status_code == 404

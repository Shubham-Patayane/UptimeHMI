"""A projects server with accounts, for tests that work with several projects."""

from station.server.projects import create_projects_app
from tests.station.conftest import Served


class Host(Served):
    def __init__(self, directory, accounts=None, endpoints=None) -> None:
        super().__init__(create_projects_app(directory, accounts=accounts, endpoints=endpoints))
        self.manager = self.app.state.manager

    def manage(self, action, project_id, name=None, cookie=""):
        return self.post(
            "/api/projects", {"action": action, "id": project_id, "name": name}, cookie
        )

    def list(self):
        return self.get("/api/projects").json()

    def connect(self, project_id, cookie=""):
        return self.events(f"/projects/{project_id}/api/stream", cookie)

    def command(self, project_id, body, cookie=""):
        return self.post(f"/projects/{project_id}/api/command", body, cookie)

"""Projects-server HTTP link used by a client-PC sequence host."""

from __future__ import annotations

import hashlib
import json
from collections.abc import Callable
from typing import Any

import httpx

from station.client.logger.errors import LinkError, refuse

# These carry a whole project or minutes of history.
_LARGE = ("/document", "/missed")


def digest(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


class HostLink:
    """Requests to the projects server as this paired PC."""

    def __init__(self, origin: str, verify: Any, token: str) -> None:
        self.origin = origin
        self._http = httpx.AsyncClient(
            base_url=origin,
            verify=verify,
            timeout=5,
            follow_redirects=False,
            trust_env=False,
            headers={"authorization": f"Bearer {token}"},
        )

    async def _post(self, path: str, body: Any) -> Any:
        try:
            response = await self._http.post(
                path,
                content=json.dumps(body),
                headers={"content-type": "application/json", "origin": self.origin},
                timeout=60 if path.endswith(_LARGE) else 5,
            )
        except httpx.HTTPError:
            raise LinkError("Cannot reach the UptimeHMI server") from None
        refuse(response)
        return response.json()

    async def sync(self, body: dict[str, Any]) -> dict[str, Any]:
        return await self._post("/api/sequence-host/sync", body)

    async def authorize(self, project: str, grant: str) -> dict[str, Any]:
        return await self._post(f"/api/sequence-host/{project}/authorize", {"grant": grant})

    async def journal(self, project: str, entries: list[dict[str, Any]]) -> int:
        return int(
            (await self._post(f"/api/sequence-host/{project}/journal", {"entries": entries}))["ack"]
        )

    async def document(self, project: str) -> dict[str, Any]:
        """This PC's copy of a project."""
        return await self._ask(project, "document", {})

    async def visitor(self, project: str, ticket: Any) -> dict[str, Any]:
        return await self._ask(project, "visitor", {"ticket": ticket})

    async def missed(self, project: str, history: dict[str, Any]) -> None:
        await self._ask(project, "missed", history)

    async def _ask(self, project: str, what: str, body: Any) -> Any:
        return await self._post(f"/api/sequence-host/{project}/{what}", body)

    async def close(self) -> None:
        await self._http.aclose()


type LinkFactory = Callable[[str], HostLink]

"""Live values from the station on this PC, for when the server does not answer."""

import json
import time
from collections.abc import Callable
from typing import Any

import httpx

from station.client.logger.errors import LinkError
from station.client.logger.link import ServerLink
from station.core.tags import TAGS
from station.server.worker import SECRET_HEADER, USER_HEADER

# The port and the secret of the project's station on this PC, None while it does not run.
type Nearby = Callable[[], tuple[int, str] | None]

_AWAY_SECONDS = 10.0
_READER = json.dumps({"name": "Data logger", "role": "operator", "local": False})


class NearbyLink:
    """Reads the station on this PC where possible, otherwise the server, so logging never waits for
    the network. Simulator tags differ between the two: with them the server comes first."""

    def __init__(self, server: ServerLink, nearby: Nearby, tags: list[str]) -> None:
        self._server, self._nearby = server, nearby
        simulated = {tag["id"] for tag in TAGS}
        self._server_first = any(tag in simulated for tag in tags)
        self._away_until = 0.0
        self._http = httpx.Client(timeout=5, trust_env=False)

    def samples(self, since: int, rate: int, epoch: str) -> dict[str, Any]:
        if self._server_first and time.monotonic() >= self._away_until:
            try:
                return self._server.samples(since, rate, epoch)
            except LinkError as error:
                if error.denied or self._nearby() is None:
                    raise
                self._away_until = time.monotonic() + _AWAY_SECONDS
        if (address := self._nearby()) is None:
            return self._server.samples(since, rate, epoch)
        return self._ask(address, since, rate, epoch)

    def _ask(self, address: tuple[int, str], since: int, rate: int, epoch: str) -> dict[str, Any]:
        port, secret = address
        try:
            answer = self._http.get(
                f"http://127.0.0.1:{port}/api/datalog/samples",
                params={"since": since, "rate": rate, "epoch": epoch},
                headers={SECRET_HEADER: secret, USER_HEADER: _READER},
            )
            answer.raise_for_status()
        except httpx.HTTPError:
            raise LinkError("The project is starting on this PC") from None
        return answer.json()

    def close(self) -> None:
        self._http.close()
        self._server.close()

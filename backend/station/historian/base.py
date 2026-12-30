"""What every sample store can do."""

from typing import Any, Protocol

from station.core.wire import MAX_SAFE_INTEGER


class Historian(Protocol):
    def write(
        self, at: int, values: dict[str, Any], quality: dict[str, Any] | None = None
    ) -> None: ...

    def write_batch(
        self, rows: list[tuple[int, dict[str, Any], dict[str, Any] | None]]
    ) -> None: ...

    def query(
        self, since: int, limit: int, end: int = MAX_SAFE_INTEGER
    ) -> list[dict[str, Any]]: ...

    def window(self, start: int, end: int) -> list[dict[str, Any]]: ...

    def retention(self, cutoff: int) -> None: ...

    def status(self) -> dict[str, Any]: ...

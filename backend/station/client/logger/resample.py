"""Turn source updates into rows on the chosen rate's grid."""

from typing import Any

from station.datalog import Row


class Resampler:
    """Turn source updates into rows on the chosen rate's grid.

    A row at time t holds each tag's latest value at t, but only where that tag's source produced
    a new reading since the previous row; otherwise the cell stays empty. Rows with no new reading
    are not written, so a source slower than the rate never shows up as repeated values."""

    def __init__(self, tags: list[str], rate: int) -> None:
        self.tags = tags
        self.period = 1000 // rate
        self.blank = 0
        self._pending: list[dict[str, Any]] = []
        self._sources: dict[str, int] = {}

    def _slot(self, update: dict[str, Any]) -> int:
        return -(-update["at"] // self.period) * self.period

    def feed(self, updates: list[dict[str, Any]], now: int) -> list[Row]:
        self._pending.extend(updates)
        ready = [update for update in self._pending if self._slot(update) <= now]
        self._pending = self._pending[len(ready) :]
        latest: dict[int, dict[str, Any]] = {}
        for update in ready:
            latest[self._slot(update)] = update
        rows: list[Row] = []
        for at, update in latest.items():
            values: list[Any] = []
            quality: list[Any] = []
            stamps: list[Any] = []
            marks = update.get("quality") if isinstance(update.get("quality"), dict) else {}
            for tag in self.tags:
                source = update["sources"].get(tag)
                if (
                    source is not None
                    and tag in update["values"]
                    and source > self._sources.get(tag, -1)
                ):
                    values.append(update["values"][tag])
                    self._sources[tag] = source
                    mark = marks.get(tag) if isinstance(marks.get(tag), dict) else {}
                    quality.append(mark.get("status") if mark else None)
                    stamps.append(mark.get("sourceAt") if mark else source)
                else:
                    values.append(None)
                    quality.append(None)
                    stamps.append(None)
            if any(value is not None for value in values):
                self.blank += values.count(None)
                rows.append((at, values, quality, stamps))
        return rows

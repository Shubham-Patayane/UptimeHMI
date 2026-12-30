"""Tag statistics, alarms and activity for one report window."""

import sqlite3
from collections.abc import Iterator
from typing import Any

from station.core import wire
from station.core.tags import TAGS, find_tag
from station.historian import Historian, SqliteHistorian
from station.reports.parse import BUCKETS, HOUR, ROW_LIMIT, SAMPLE_LIMIT


def _round(value: Any) -> Any:
    if value is None:
        return None
    rounded = round(float(value), 4)
    return int(rounded) if rounded.is_integer() else rounded


def compute(
    db: sqlite3.Connection,
    report: dict[str, Any],
    project: dict[str, Any],
    start: int,
    end: int,
    now: int | None = None,
    historian: Historian | None = None,
) -> dict[str, Any]:
    """Summarise [start, end]. Tag samples come from the historian; alarms and activity stay in SQLite."""
    now = wire.now() if now is None else now
    signals = [*TAGS, *project["opc"]["tags"]]
    sections = report["sections"]
    store = historian if historian is not None else SqliteHistorian(db)
    result: dict[str, Any] = {
        "id": report["id"],
        "name": report["name"],
        "project": project["name"],
        "from": start,
        "to": end,
        "generatedAt": now,
        "sections": sections,
        "tags": [],
        "alarms": None,
        "activity": None,
    }
    tags = report["tags"] if "summary" in sections or "trend" in sections else []
    if tags:
        result["tags"] = _tag_stats(store, tags, signals, start, end, "trend" in sections)
    if "alarms" in sections:
        result["alarms"] = _alarms(db, start, end, min(end, now))
    if "activity" in sections:
        rows = db.execute(
            "SELECT at, actor, action, detail FROM entries WHERE at >= ? AND at <= ? ORDER BY at, rowid LIMIT ?",
            (start, end, ROW_LIMIT + 1),
        ).fetchall()
        result["activity"] = {
            "entries": [
                dict(zip(("at", "actor", "action", "detail"), row, strict=True))
                for row in rows[:ROW_LIMIT]
            ],
            "truncated": len(rows) > ROW_LIMIT,
        }
    return result


def _number(value: Any) -> float | None:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return None
    return float(value)


def _each_sample(historian: Historian, start: int, end: int) -> Iterator[dict[str, Any]]:
    seen = 0
    cursor = start
    while cursor <= end and seen < SAMPLE_LIMIT:
        stop = min(end, cursor + HOUR - 1)
        for sample in historian.window(cursor, stop):
            if seen >= SAMPLE_LIMIT:
                return
            seen += 1
            yield sample
        cursor = stop + 1


def _tag_stats(
    historian: Historian,
    tags: list[str],
    signals: list[dict[str, Any]],
    start: int,
    end: int,
    trend: bool,
) -> list[dict[str, Any]]:
    counts = [0] * len(tags)
    totals = [0.0] * len(tags)
    lows: list[float | None] = [None] * len(tags)
    highs: list[float | None] = [None] * len(tags)
    lasts: list[float | None] = [None] * len(tags)
    buckets: list[dict[int, list[float]]] = [{} for _ in tags]
    span = end - start + 1
    for sample in _each_sample(historian, start, end):
        values = sample["values"]
        at = sample["at"]
        bucket = (at - start) * BUCKETS // span
        for index, tag in enumerate(tags):
            value = _number(values.get(tag))
            if value is None:
                continue
            counts[index] += 1
            totals[index] += value
            lasts[index] = value
            lows[index] = value if lows[index] is None else min(lows[index], value)
            highs[index] = value if highs[index] is None else max(highs[index], value)
            if trend:
                held = buckets[index].setdefault(bucket, [0.0, 0.0])
                held[0] += value
                held[1] += 1
    stats = []
    for index, tag in enumerate(tags):
        signal = find_tag(tag, signals)
        count = counts[index]
        stats.append(
            {
                "id": tag,
                "label": signal["label"] if signal else tag,
                "unit": signal["unit"] if signal else "",
                "min": _round(lows[index]),
                "max": _round(highs[index]),
                "avg": _round(totals[index] / count if count else None),
                "last": _round(lasts[index]),
                "count": count,
                "points": sorted(
                    (bucket, total / n) for bucket, (total, n) in buckets[index].items()
                ),
            }
        )
    return stats


def _alarms(db: sqlite3.Connection, start: int, end: int, until: int) -> dict[str, Any]:
    rows = [
        dict(
            zip(
                (
                    "id",
                    "ruleId",
                    "label",
                    "severity",
                    "tag",
                    "raisedAt",
                    "clearedAt",
                    "clearReason",
                    "ackBy",
                    "ackAt",
                ),
                row,
                strict=True,
            )
        )
        for row in db.execute(
            "SELECT id, ruleId, label, severity, tag, raisedAt, clearedAt, clearReason, ackBy, ackAt FROM alarms "
            "WHERE raisedAt <= ? AND (clearedAt IS NULL OR clearedAt >= ?) ORDER BY raisedAt, id",
            (end, start),
        )
    ]
    summary: dict[str, dict[str, Any]] = {}
    for row in rows:
        stop = row["clearedAt"] if row["clearedAt"] is not None else until
        active = max(0, min(stop, end) - max(row["raisedAt"], start))
        item = summary.setdefault(
            row["ruleId"],
            {
                "ruleId": row["ruleId"],
                "label": row["label"],
                "severity": row["severity"],
                "count": 0,
                "activeMs": 0,
            },
        )
        item["label"], item["severity"] = row["label"], row["severity"]
        item["count"] += 1
        item["activeMs"] += active
    ranked = sorted(
        summary.values(), key=lambda item: (-item["count"], -item["activeMs"], item["label"])
    )
    return {"summary": ranked, "events": rows[:ROW_LIMIT], "truncated": len(rows) > ROW_LIMIT}

"""The same alarms on two stations: a client PC and the server both watch a project's PLC.

Each raises its own occurrences, so an acknowledgement travels by rule, never by occurrence ID."""

import sqlite3
from typing import Any

from station.core import wire

# A cleared occurrence counts as the same one when both stations raised it about together.
_TOGETHER_MS = 60_000
_ACK_AGE_MS = 24 * 3600_000
_LATEST = "SELECT * FROM alarms WHERE id IN (SELECT max(id) FROM alarms GROUP BY ruleId)"


def recent_acks(db: sqlite3.Connection) -> list[dict[str, Any]]:
    """Who acknowledged the latest occurrence of each rule."""
    rows = db.execute(f"{_LATEST} AND ackAt > ?", (wire.now() - _ACK_AGE_MS,))
    return [
        {
            "ruleId": row["ruleId"],
            "raisedAt": row["raisedAt"],
            "active": row["clearedAt"] is None,
            "by": row["ackBy"],
            "at": row["ackAt"],
        }
        for row in rows
    ]


def take_acks(db: sqlite3.Connection, acks: list[dict[str, Any]]) -> None:
    """Acknowledge here what was acknowledged on the other station."""
    if not acks:
        return
    open_here = {row["ruleId"]: row for row in db.execute(f"{_LATEST} AND ackAt IS NULL")}
    for ack in acks:
        row = open_here.get(ack["ruleId"])
        if row is None or (row["clearedAt"] is None) != ack["active"]:
            continue
        if ack["active"] or abs(row["raisedAt"] - ack["raisedAt"]) < _TOGETHER_MS:
            db.execute(
                "UPDATE alarms SET ackBy = ?, ackAt = ? WHERE id = ?",
                (ack["by"], ack["at"], row["id"]),
            )


def mirror_shelves(
    db: sqlite3.Connection, rules: list[dict[str, Any]], shelves: list[dict[str, Any]]
) -> None:
    """Shelve here exactly what is shelved on the server."""
    labels = {rule["id"]: rule["label"] for rule in rules}
    wanted = {item["ruleId"]: item for item in shelves if item["ruleId"] in labels}
    held = {row["ruleId"]: row["at"] for row in db.execute("SELECT ruleId, at FROM shelves")}
    for rule in held.keys() - wanted.keys():
        db.execute("DELETE FROM shelves WHERE ruleId = ?", (rule,))
    for rule, item in wanted.items():
        if held.get(rule) == item["at"]:
            continue
        db.execute(
            "INSERT OR REPLACE INTO shelves (ruleId, label, byName, at, until, reason) "
            "VALUES (?, ?, ?, ?, ?, ?)",
            (rule, labels[rule], item["by"], item["at"], item["until"], item["reason"]),
        )
        db.execute(
            "UPDATE alarms SET clearedAt = ?, clearReason = 'shelved' "
            "WHERE ruleId = ? AND clearedAt IS NULL",
            (wire.now(), rule),
        )


def ended_between(db: sqlite3.Connection, start: int, end: int) -> list[dict[str, Any]]:
    """Occurrences raised in a period that are over by now."""
    rows = db.execute(
        "SELECT ruleId, label, tag, severity, raisedAt, clearedAt, clearReason, ackBy, ackAt "
        "FROM alarms WHERE raisedAt BETWEEN ? AND ? AND clearedAt IS NOT NULL ORDER BY id LIMIT 500",
        (start, end),
    )
    return [dict(row) for row in rows]


def add_missed(db: sqlite3.Connection, alarms: list[dict[str, Any]]) -> None:
    """Keep occurrences this station did not see itself, because it was off."""
    for alarm in alarms:
        known = db.execute(
            "SELECT 1 FROM alarms WHERE ruleId = ? AND raisedAt < ? AND "
            "(clearedAt IS NULL OR clearedAt > ?)",
            (
                alarm["ruleId"],
                alarm["clearedAt"] + _TOGETHER_MS // 30,
                alarm["raisedAt"] - _TOGETHER_MS // 30,
            ),
        ).fetchone()
        if known:
            continue
        db.execute(
            "INSERT INTO alarms (ruleId, label, tag, severity, raisedAt, clearedAt, clearReason, "
            "ackBy, ackAt) VALUES (:ruleId, :label, :tag, :severity, :raisedAt, :clearedAt, "
            ":clearReason, :ackBy, :ackAt)",
            alarm,
        )

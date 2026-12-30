"""Alarm occurrences and shelves of one station, in the station database."""

import sqlite3
from collections.abc import Callable
from contextlib import AbstractContextManager
from typing import Any

from station.alarms.rules import TANK_ALARMS, alarm_condition, parse_shelve
from station.core import wire
from station.core.wire import InputError, dumps
from station.storage.alarm_changes import binding, describe

MINUTE = 60 * 1000


class AlarmLog:
    """The journal owns the database and its transactions: `prepare`, `sample` and `publish` run
    inside one that is open, the operator's actions open their own."""

    def __init__(
        self,
        db: sqlite3.Connection,
        transaction: Callable[[], AbstractContextManager[None]],
        log: Callable[[str, str, str], None],
        clock: Callable[[], int],
    ) -> None:
        self._db = db
        self._transaction = transaction
        self._log = log
        self._clock = clock
        # Rule ID → (transition awaiting its on/off delay, when its condition began holding).
        self._pending: dict[str, tuple[str, int]] = {}

    def prepare(self, now: int) -> None:
        """Create or upgrade the tables. Legacy rows retain their original occurrence IDs,
        timestamps and acknowledgement history."""
        db = self._db
        db.execute("""CREATE TABLE IF NOT EXISTS alarms (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            label TEXT NOT NULL, raisedAt INTEGER NOT NULL, clearedAt INTEGER,
            ackBy TEXT, ackAt INTEGER,
            ruleId TEXT NOT NULL, tag TEXT NOT NULL, severity TEXT NOT NULL, clearReason TEXT
        )""")
        db.execute("CREATE INDEX IF NOT EXISTS alarm_clear_time ON alarms(clearedAt)")
        if not any(
            column["name"] == "ruleId" for column in db.execute("PRAGMA table_info(alarms)")
        ):
            db.execute("DROP INDEX IF EXISTS active_alarm")
            db.execute("ALTER TABLE alarms ADD COLUMN ruleId TEXT NOT NULL DEFAULT 'legacy'")
            db.execute("ALTER TABLE alarms ADD COLUMN tag TEXT NOT NULL DEFAULT 'level'")
            db.execute("ALTER TABLE alarms ADD COLUMN severity TEXT NOT NULL DEFAULT 'warning'")
            db.execute("ALTER TABLE alarms ADD COLUMN clearReason TEXT")
            for rule in TANK_ALARMS:
                db.execute(
                    "UPDATE alarms SET ruleId = ? WHERE label = ?", (rule["id"], rule["label"])
                )
        # The simulator resets on restart; a disconnected field source has no new
        # observation, so its active occurrences (including acks) must survive.
        db.execute(
            "UPDATE alarms SET clearedAt = ?, clearReason = 'restart' "
            "WHERE clearedAt IS NULL AND substr(tag, 1, 3) NOT IN ('ua_', 'mb_', 'sh_')",
            (now,),
        )
        db.execute(
            "CREATE UNIQUE INDEX IF NOT EXISTS active_rule ON alarms(ruleId) WHERE clearedAt IS NULL"
        )
        db.execute(
            "CREATE TABLE IF NOT EXISTS shelves (ruleId TEXT PRIMARY KEY, label TEXT NOT NULL, "
            "byName TEXT NOT NULL, at INTEGER NOT NULL, until INTEGER, reason TEXT NOT NULL)"
        )

    def _settled(self, rule: dict[str, Any], condition: str, active: bool, at: int) -> str | None:
        """The transition due once the condition has held continuously for the rule's on/off delay.
        Anything else in between (hysteresis band, unavailable reading) restarts the wait."""
        due = (
            "raise"
            if condition == "raise" and not active
            else "clear" if condition == "clear" and active else None
        )
        if due is None:
            self._pending.pop(rule["id"], None)
            return None
        pending = self._pending.get(rule["id"])
        if pending is None or pending[0] != due:
            pending = self._pending[rule["id"]] = (due, at)
        if at - pending[1] < rule.get("onDelayMs" if due == "raise" else "offDelayMs", 0):
            return None
        del self._pending[rule["id"]]
        return due

    def _expire_shelves(self, at: int) -> None:
        for row in self._db.execute("SELECT * FROM shelves WHERE until <= ?", (at,)).fetchall():
            self._db.execute("DELETE FROM shelves WHERE ruleId = ?", (row["ruleId"],))
            self._log(
                "Server",
                "Shelve expired",
                f"{row['label']} ({row['ruleId']}) · shelved by {row['byName']}",
            )

    def sample(
        self, rules: list[dict[str, Any]], values: dict[str, Any], at: int
    ) -> list[dict[str, Any]]:
        """Raise and clear alarms for these values; returns what changed, to announce once committed."""
        self._expire_shelves(at)
        shelved = {row["ruleId"] for row in self._db.execute("SELECT ruleId FROM shelves")}
        active = {
            row["ruleId"]: row["id"]
            for row in self._db.execute("SELECT ruleId, id FROM alarms WHERE clearedAt IS NULL")
        }
        events: list[dict[str, Any]] = []
        for rule in rules:
            if rule["id"] in shelved:
                self._pending.pop(rule["id"], None)
                continue
            value = values.get(rule["tag"])
            due = self._settled(rule, alarm_condition(rule, value), rule["id"] in active, at)
            if due == "raise":
                cursor = self._db.execute(
                    "INSERT INTO alarms (ruleId, label, tag, severity, raisedAt) VALUES (?, ?, ?, ?, ?)",
                    (rule["id"], rule["label"], rule["tag"], rule["severity"], at),
                )
                events.append(
                    {
                        "event": "raise",
                        "rule": rule,
                        "id": cursor.lastrowid,
                        "value": value,
                        "at": at,
                    }
                )
            elif due == "clear":
                self._db.execute(
                    "UPDATE alarms SET clearedAt = ?, clearReason = 'normal' WHERE ruleId = ? AND clearedAt IS NULL",
                    (at, rule["id"]),
                )
                events.append(
                    {
                        "event": "clear",
                        "rule": rule,
                        "id": active[rule["id"]],
                        "value": value,
                        "at": at,
                    }
                )
        return events

    def publish(
        self,
        previous: dict[str, Any],
        next_project: dict[str, Any],
        log: Callable[[str, str], None],
    ) -> None:
        """A redefined trigger must not inherit an operator's ack for a different condition.
        A purely descriptive edit keeps the original occurrence."""
        now = wire.now()
        before = {rule["id"] for rule in previous["alarms"]}
        after = {rule["id"]: rule for rule in next_project["alarms"]}
        for rule in previous["alarms"]:
            updated = after.get(rule["id"])
            changed = updated is not None and binding(previous, rule) != binding(
                next_project, updated
            )
            if not changed and updated is not None and dumps(updated) == dumps(rule):
                continue
            self._pending.pop(rule["id"], None)
            if updated is None:
                self._db.execute("DELETE FROM shelves WHERE ruleId = ?", (rule["id"],))
            if updated is None or not updated["enabled"] or changed:
                reason = (
                    "removed"
                    if updated is None
                    else "disabled" if not updated["enabled"] else "changed"
                )
                self._db.execute(
                    "UPDATE alarms SET clearedAt = ?, clearReason = ? WHERE ruleId = ? AND clearedAt IS NULL",
                    (now, reason, rule["id"]),
                )
            else:
                self._db.execute(
                    "UPDATE alarms SET label = ?, severity = ? WHERE ruleId = ? AND clearedAt IS NULL",
                    (updated["label"], updated["severity"], rule["id"]),
                )
            if updated is None:
                action = "Removed"
            elif updated["enabled"] == rule["enabled"]:
                action = "Edited"
            else:
                action = "Enabled" if updated["enabled"] else "Disabled"
            log(f"{action} alarm rule", describe(updated or rule))
        for rule in next_project["alarms"]:
            if rule["id"] not in before:
                log("Added alarm rule", describe(rule))

    def recent(self) -> list[dict[str, Any]]:
        rows = self._db.execute(
            "SELECT * FROM alarms ORDER BY (clearedAt IS NULL) DESC, id DESC LIMIT 100"
        )
        return [dict(row) for row in rows]

    def active(self) -> dict[str, Any]:
        """How many alarms are active, and the name of the newest one."""
        rows = self._db.execute("SELECT label FROM alarms WHERE clearedAt IS NULL ORDER BY id DESC")
        labels = [row["label"] for row in rows]
        return {"count": len(labels), "label": labels[0] if labels else ""}

    def acknowledge(self, alarm_id: Any, actor: str) -> None:
        if (
            not wire.is_safe_integer(alarm_id)
            or alarm_id <= 0
            or not isinstance(actor, str)
            or not actor.strip()
        ):
            raise InputError("Invalid acknowledgement")
        with self._transaction():
            alarm = self._db.execute(
                "SELECT * FROM alarms WHERE id = ?", (int(alarm_id),)
            ).fetchone()
            if alarm is None:
                raise InputError("Unknown alarm")
            # Panels race to ack the same occurrence; only the first operator is recorded.
            if alarm["ackAt"] is not None:
                raise InputError(f"Alarm already acknowledged by {alarm['ackBy']}")
            self._db.execute(
                "UPDATE alarms SET ackBy = ?, ackAt = ? WHERE id = ?",
                (actor, wire.now(), alarm["id"]),
            )
            state = "active" if alarm["clearedAt"] is None else "ended"
            self._log(
                actor,
                "Acknowledge alarm",
                f"{alarm['label']} (#{alarm['id']}) · {alarm['severity']} · "
                f"rule {alarm['ruleId']} · {alarm['tag']} · {state}",
            )

    def shelve(
        self, rules: list[dict[str, Any]], rule_id: Any, minutes: Any, reason: Any, actor: str
    ) -> None:
        """A shelved rule neither raises nor notifies; shelving ends its active occurrence."""
        rule = next((rule for rule in rules if rule["id"] == rule_id), None)
        if rule is None:
            raise InputError("Unknown alarm rule")
        minutes, reason = parse_shelve(minutes, reason)
        at = self._clock()
        until = None if minutes is None else at + minutes * MINUTE
        with self._transaction():
            self._db.execute(
                "INSERT OR REPLACE INTO shelves (ruleId, label, byName, at, until, reason) VALUES (?, ?, ?, ?, ?, ?)",
                (rule["id"], rule["label"], actor, at, until, reason),
            )
            self._db.execute(
                "UPDATE alarms SET clearedAt = ?, clearReason = 'shelved' WHERE ruleId = ? AND clearedAt IS NULL",
                (at, rule["id"]),
            )
            self._pending.pop(rule["id"], None)
            span = "until unshelved" if minutes is None else f"for {minutes} min"
            self._log(
                actor,
                "Shelve alarm",
                f"{rule['label']} ({rule['id']}) · {rule['severity']} · {span} · {reason}",
            )

    def unshelve(self, rule_id: Any, actor: str) -> None:
        with self._transaction():
            row = (
                self._db.execute("SELECT * FROM shelves WHERE ruleId = ?", (rule_id,)).fetchone()
                if isinstance(rule_id, str)
                else None
            )
            if row is None:
                raise InputError("Alarm is not shelved")
            self._db.execute("DELETE FROM shelves WHERE ruleId = ?", (rule_id,))
            self._log(
                actor, "Unshelve alarm", f"{row['label']} ({rule_id}) · shelved by {row['byName']}"
            )

    def shelves(self) -> list[dict[str, Any]]:
        rows = self._db.execute(
            'SELECT ruleId, byName AS "by", at, until, reason FROM shelves '
            "WHERE until IS NULL OR until > ? ORDER BY at DESC",
            (self._clock(),),
        )
        return [dict(row) for row in rows]

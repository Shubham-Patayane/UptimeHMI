"""What client PCs send to the projects server, checked before anything uses it."""

import re
from typing import Any

from station.core import wire
from station.core.wire import InputError, has_control, text_length
from station.sequences.program import LIMITS

JOURNAL_BATCH = 200
SAMPLE_BATCH = 600
ALARM_LIMIT = 500
_ALARM_TEXTS = {"label": 80, "tag": 64, "severity": 20, "clearReason": 20}
_RULE_ID = re.compile(r"[\w-]{1,64}", re.ASCII)
_STATES = ("idle", "running", "stopped", "completed", "failed")
_RUN_ID = re.compile(r"[a-f0-9]{0,32}")
_DIGEST = re.compile(r"(?:[a-f0-9]{64})?")


def _text(value: Any, limit: int) -> bool:
    return isinstance(value, str) and text_length(value) <= limit and not has_control(value)


def pc_name(value: Any) -> str:
    if not _text(value, 48) or not value.strip():
        raise InputError("Use a PC name of 1–48 printable characters")
    return value.strip()


def parse_report(raw: Any) -> dict[str, Any]:
    """One project in a host PC's sync request."""
    version, active, release = (
        wire.field(raw, "version"),
        wire.field(raw, "active"),
        wire.field(raw, "release"),
    )
    run, run_id, stopped = (
        wire.field(raw, "run"),
        wire.field(raw, "runId"),
        wire.field(raw, "stopped"),
    )
    if (
        not wire.is_safe_integer(version)
        or not isinstance(active, bool)
        or not isinstance(release, bool)
        or not isinstance(run_id, str)
        or not _RUN_ID.fullmatch(run_id)
        or not isinstance(stopped, list)
        or len(stopped) > 20
        or any(not isinstance(item, str) or len(item) > 64 for item in stopped)
    ):
        raise InputError("Invalid host report")
    if (
        wire.field(run, "status") not in _STATES
        or not _text(run.get("message"), 200)
        or not all(
            wire.is_finite(run.get(key)) for key in ("step", "elapsed", "stepElapsed", "executed")
        )
    ):
        raise InputError("Invalid host report")
    clean_run = {
        key: run[key] for key in ("status", "message", "step", "elapsed", "stepElapsed", "executed")
    }
    opc = wire.field(raw, "opc")
    # Client apps from before server takeover leave these out; the server then never stands in.
    control, program = raw.get("control", ""), raw.get("program", "")
    by, repeats = raw.get("by", ""), raw.get("repeats", {})
    if (
        not isinstance(control, str)
        or not _DIGEST.fullmatch(control)
        or not isinstance(program, str)
        or not _DIGEST.fullmatch(program)
        or not _text(by, 80)
        or not isinstance(repeats, dict)
        or len(repeats) > LIMITS["steps"]
        or any(
            not isinstance(key, str)
            or not re.fullmatch(r"[1-9]\d?", key, re.ASCII)
            or not wire.is_safe_integer(value)
            or not 0 <= value <= LIMITS["repeats"]
            for key, value in repeats.items()
        )
    ):
        raise InputError("Invalid host report")
    return {
        "control": control,
        "program": program,
        "by": by,
        "repeats": repeats,
        # Client apps from before they ran a station of their own leave these out.
        "station": raw.get("station") is True,
        "acks": _acks(raw.get("acks", [])),
        "version": int(version),
        "active": active,
        "release": release,
        "runId": run_id,
        "stopped": stopped,
        "run": clean_run,
        "opc": opc if _text(opc, 32) else "off",
        "sequence": raw.get("sequence") if _text(raw.get("sequence"), 60) else "",
    }


def _time(value: Any) -> bool:
    return wire.is_safe_integer(value) and value >= 0


def _rule(value: Any) -> bool:
    return isinstance(value, str) and _RULE_ID.fullmatch(value) is not None


def _acks(raw: Any) -> list[dict[str, Any]]:
    if (
        not isinstance(raw, list)
        or len(raw) > ALARM_LIMIT
        or not all(
            _rule(wire.field(ack, "ruleId"))
            and _time(ack.get("raisedAt"))
            and _time(ack.get("at"))
            and isinstance(ack.get("active"), bool)
            and _text(ack.get("by"), 80)
            for ack in raw
        )
    ):
        raise InputError("Invalid host report")
    return [{key: ack[key] for key in ("ruleId", "raisedAt", "active", "by", "at")} for ack in raw]


def _missed_sample(row: Any) -> bool:
    values, quality = wire.field(row, "values"), wire.field(row, "quality")
    return (
        _time(wire.field(row, "at"))
        and isinstance(values, dict)
        and all(isinstance(value, bool) or wire.is_finite(value) for value in values.values())
        and (quality is None or isinstance(quality, dict))
    )


def _missed_alarm(row: Any) -> bool:
    return (
        _rule(wire.field(row, "ruleId"))
        and all(_text(row.get(key), limit) for key, limit in _ALARM_TEXTS.items())
        and _time(row.get("raisedAt"))
        and _time(row.get("clearedAt"))
        and (row.get("ackBy") is None or _text(row["ackBy"], 80))
        and (row.get("ackAt") is None or _time(row["ackAt"]))
    )


def parse_missed(raw: Any) -> dict[str, Any]:
    """Samples and alarms from a time the server was away, oldest first."""
    samples, alarms = wire.field(raw, "samples"), wire.field(raw, "alarms")
    if (
        not isinstance(samples, list)
        or not isinstance(alarms, list)
        or len(samples) > SAMPLE_BATCH
        or len(alarms) > ALARM_LIMIT
        or not all(_missed_sample(row) for row in samples)
        or not all(_missed_alarm(row) for row in alarms)
    ):
        raise InputError("Invalid history")
    ordered = sorted(samples, key=lambda row: row["at"])
    fields = ("ruleId", *_ALARM_TEXTS, "raisedAt", "clearedAt", "ackBy", "ackAt")
    return {
        "samples": [{key: row.get(key) for key in ("at", "values", "quality")} for row in ordered],
        "alarms": [{key: row.get(key) for key in fields} for row in alarms],
    }


def parse_entries(raw: Any) -> list[dict[str, Any]]:
    """Journal entries a host PC uploads: increasing `seq`, with time, actor, action and detail."""
    entries = wire.field(raw, "entries")
    if not isinstance(entries, list) or not entries or len(entries) > JOURNAL_BATCH:
        raise InputError("Invalid journal")
    previous = 0
    for entry in entries:
        seq, at = wire.field(entry, "seq"), wire.field(entry, "at")
        if (
            not wire.is_safe_integer(seq)
            or seq <= previous
            or not wire.is_safe_integer(at)
            or at < 0
            or not _text(entry.get("actor"), 80)
            or not _text(entry.get("action"), 120)
            or not _text(entry.get("detail"), 400)
        ):
            raise InputError("Invalid journal")
        previous = seq
    return [
        {key: entry[key] for key in ("seq", "at", "actor", "action", "detail")} for entry in entries
    ]

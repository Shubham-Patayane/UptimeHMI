"""Report definitions, schedule times and the allowed query range."""

import re
from datetime import datetime, timedelta, tzinfo
from datetime import time as clock_time
from typing import Any

from station.core import wire
from station.core.tags import find_tag
from station.core.wire import InputError, has_control, text_length

REPORT_LIMIT = 16
REPORT_TAG_LIMIT = 32
RETENTION_LIMIT = 100
HOUR = 3600_000
# The station keeps seven days of samples, alarms and activity, so no report can reach further back.
MAX_RANGE = 7 * 24 * HOUR
PERIODS = {"shift-8h": 8 * HOUR, "day": 24 * HOUR, "week": 7 * 24 * HOUR, "custom": 0}
SECTIONS = ("summary", "alarms", "trend", "activity")
SCHEDULES = ("none", "daily", "shift")
BUCKETS = 120
ROW_LIMIT = 1000
# 1 Hz for the stored week, plus an hour of slack. Read in hour pages so a week never lands in memory at once.
SAMPLE_LIMIT = 7 * 24 * 3600 + 3600
_FIELDS = {"id", "name", "tags", "period", "sections", "schedule", "at", "retention"}
_ID = re.compile(r"[\w-]{1,48}", re.ASCII)
_AT = re.compile(r"([01]\d|2[0-3]):[0-5]\d", re.ASCII)
_FILE = re.compile(r"([\w-]{1,48})--(\d{1,16})_(\d{1,16})\.(html|csv)", re.ASCII)
_MEDIA = {"html": "text/html; charset=utf-8", "csv": "text/csv; charset=utf-8"}


def _report(report: Any, signals: list[dict[str, Any]], ids: set[str]) -> dict[str, Any]:
    if (
        not isinstance(report, dict)
        or not isinstance(report.get("id"), str)
        or not _ID.fullmatch(report["id"])
        or report["id"] in ids
    ):
        raise InputError("Reports need unique, valid IDs")
    ids.add(report["id"])
    if any(key not in _FIELDS for key in report):
        raise InputError("Unexpected report field")
    name, tags, period = report.get("name"), report.get("tags"), report.get("period")
    sections, schedule, at, retention = (
        report.get("sections"),
        report.get("schedule"),
        report.get("at"),
        report.get("retention"),
    )
    if not isinstance(name, str) or not name.strip() or text_length(name) > 48 or has_control(name):
        raise InputError("Report names must contain 1–48 printable characters")
    label = name.strip()
    if (
        not isinstance(tags, list)
        or len(tags) > REPORT_TAG_LIMIT
        or len({wire.dumps(tag) for tag in tags}) != len(tags)
    ):
        raise InputError(f"Report “{label}” needs up to {REPORT_TAG_LIMIT} distinct tags")
    for tag in tags:
        signal = find_tag(tag, signals) if isinstance(tag, str) else None
        if signal is None or signal["type"] != "number":
            raise InputError(
                f"Report “{label}” can only summarise numeric signals. Rebind or remove {tag}."
            )
    if period not in PERIODS:
        raise InputError("Choose a report period")
    if (
        not isinstance(sections, list)
        or not sections
        or len({wire.dumps(s) for s in sections}) != len(sections)
        or any(section not in SECTIONS for section in sections)
    ):
        raise InputError("Choose at least one report section")
    if schedule not in SCHEDULES:
        raise InputError("Choose a report schedule")
    if not isinstance(at, str) or not _AT.fullmatch(at):
        raise InputError("Enter the schedule time as HH:MM")
    if not wire.is_integer(retention) or not 1 <= retention <= RETENTION_LIMIT:
        raise InputError(f"Keep 1–{RETENTION_LIMIT} scheduled reports")
    if period == "custom" and schedule != "none":
        raise InputError("Custom-period reports run on demand only")
    return {
        "id": report["id"],
        "name": label,
        "tags": list(tags),
        "period": period,
        "sections": [section for section in SECTIONS if section in sections],
        "schedule": schedule,
        "at": at,
        "retention": retention,
    }


def parse_reports(reports: Any, signals: list[dict[str, Any]]) -> list[dict[str, Any]]:
    if not isinstance(reports, list) or len(reports) > REPORT_LIMIT:
        raise InputError(f"Use up to {REPORT_LIMIT} reports")
    ids: set[str] = set()
    return [_report(report, signals, ids) for report in reports]


# --- Scheduling ---------------------------------------------------------------------------------


def _localize(wall: datetime, zone: tzinfo | None) -> datetime:
    """A naive wall-clock time in `zone`, or in the station's own zone (DST-aware) when None."""
    return wall.replace(tzinfo=zone) if zone else wall.astimezone()


def next_run(report: dict[str, Any], after: int, zone: tzinfo | None = None) -> int | None:
    """The first scheduled time strictly after `after` (ms). Computed from the wall clock alone, so a
    restarted station resumes the same timetable."""
    if report["schedule"] == "none":
        return None
    hours, minutes = (int(part) for part in report["at"].split(":"))
    step = 24 if report["schedule"] == "daily" else 8
    day = datetime.fromtimestamp(after / 1000, zone).date()
    candidates = []
    for offset in (-1, 0, 1):
        base = datetime.combine(day + timedelta(days=offset), clock_time(hours, minutes))
        for shift in range(0, 24, step):
            at = int(_localize(base + timedelta(hours=shift), zone).timestamp() * 1000)
            if at > after:
                candidates.append(at)
    return min(candidates)


def scheduled_range(report: dict[str, Any], run_at: int) -> tuple[int, int]:
    return run_at - PERIODS[report["period"]], run_at


def check_range(start: Any, end: Any) -> tuple[int, int]:
    if not wire.is_safe_integer(start) or not wire.is_safe_integer(end) or start >= end:
        raise InputError("The start must be before the end")
    if end - start > MAX_RANGE:
        raise InputError("A report covers at most 7 days")
    return int(start), int(end)

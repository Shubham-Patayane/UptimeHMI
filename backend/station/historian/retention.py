"""How long samples are kept."""

import os

HOUR = 60 * 60 * 1000


DEFAULT_RETENTION_DAYS = 7


def retention_days() -> int:
    raw = os.environ.get("UPTIME_HMI_RETENTION_DAYS", str(DEFAULT_RETENTION_DAYS))
    try:
        days = int(raw)
    except ValueError:
        days = DEFAULT_RETENTION_DAYS
    return max(1, min(days, 3650))


def retention_ms() -> int:
    return retention_days() * 24 * HOUR

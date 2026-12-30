"""Logging settings rules shared by the client logger and the projects server."""

import os
import re
import tempfile
from pathlib import Path
from typing import Any

from station.core.wire import InputError, has_control

RATES = (1, 2, 5, 10)
FORMATS = ("csv", "sqlite")
ROTATIONS = (15, 60, 360, 1440)
SOURCES = ("server", "plc")
# Minutes between client uploads; 0 sends continuously.
SYNC_EVERY = (0, 15, 60, 360, 1440)
MAX_TAGS = 200
UPLOAD_LIMIT = 1024 * 1024
_TAG = re.compile(r"[A-Za-z][\w-]{0,43}", re.ASCII)
_OPERATOR_ROLES = ("operator", "engineer", "admin")


def validate_config(raw: Any) -> dict[str, Any]:
    """Normalise logging settings from the page; the message of any error is shown to the operator."""
    if not isinstance(raw, dict):
        raise InputError("Expected logging settings")
    enabled, sync = raw.get("enabled"), raw.get("sync")
    if not isinstance(enabled, bool) or not isinstance(sync, bool):
        raise InputError("Choose whether logging and server sync are on")
    tags = raw.get("tags")
    if (
        not isinstance(tags, list)
        or len(tags) > MAX_TAGS
        or any(not isinstance(tag, str) or not _TAG.fullmatch(tag) for tag in tags)
    ):
        raise InputError(f"Choose up to {MAX_TAGS} valid signals")
    tags = list(dict.fromkeys(tags))
    if enabled and not tags:
        raise InputError("Choose at least one signal to log")
    rate = raw.get("rate")
    if isinstance(rate, bool) or rate not in RATES:
        raise InputError("Choose a sample rate of 1, 2, 5 or 10 Hz")
    formats = raw.get("formats")
    if not isinstance(formats, list) or not formats or any(item not in FORMATS for item in formats):
        raise InputError("Choose CSV, SQLite or both")
    rotation = raw.get("rotation")
    if isinstance(rotation, bool) or rotation not in ROTATIONS:
        raise InputError("Start a new CSV file every 15 min, 1 h, 6 h or 24 h")
    directory = raw.get("directory")
    if (
        not isinstance(directory, str)
        or not directory.strip()
        or len(directory) > 240
        or has_control(directory)
        or not Path(directory.strip()).is_absolute()
    ):
        raise InputError("Enter a full folder path, for example C:\\UptimeHMILogs")
    source = raw.get("source", "server")
    if source not in SOURCES:
        raise InputError("Choose whether to read values from the server or the PLC")
    return {
        "enabled": enabled,
        "tags": tags,
        "rate": int(rate),
        "formats": [f for f in FORMATS if f in formats],
        "rotation": int(rotation),
        "directory": directory.strip(),
        "sync": sync,
        "source": source,
    }


def check_directory(directory: str | os.PathLike[str]) -> None:
    """Create the folder if needed and prove a file can be written there."""
    folder = Path(directory)
    try:
        folder.mkdir(parents=True, exist_ok=True)
        with tempfile.NamedTemporaryFile(dir=folder, prefix=".uptimehmi-check-"):
            pass
    except OSError as error:
        raise InputError(f"Cannot write to {folder}: {error.strerror or error}") from None

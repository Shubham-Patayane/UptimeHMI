import ipaddress
import os
import re
from collections.abc import Mapping
from dataclasses import dataclass
from urllib.parse import urlsplit

from station.core import wire

_ID = re.compile(r"[a-z0-9][a-z0-9_-]{0,39}")
_DEVICE = re.compile(r"con|prn|aux|nul|com\d|lpt\d")
_SECRET = re.compile(r"[A-Za-z0-9._~+/=-]{32,128}")


def is_safe_id(value: str) -> bool:
    """A station ID is both a URL segment and a directory name on Windows."""
    return bool(_ID.fullmatch(value)) and not _DEVICE.fullmatch(value)


def valid_secret(value: object) -> bool:
    return isinstance(value, str) and bool(_SECRET.fullmatch(value))


@dataclass(frozen=True)
class Destination:
    station_id: str
    origin: str
    token: str


@dataclass(frozen=True)
class StationConfig:
    directory: str
    station_id: str | None
    sync: Destination | None


def _origin(value: str) -> str | None:
    """Canonical bare origin: never forward credentials to redirects or embedded URLs."""
    try:
        url = urlsplit(value)
        explicit = url.port
    except ValueError:
        return None
    scheme, host = url.scheme.lower(), (url.hostname or "")
    if (
        scheme not in ("http", "https")
        or not host
        or url.username is not None
        or url.password is not None
    ):
        return None
    default = 443 if scheme == "https" else 80
    if ":" in host:
        host = f"[{host}]"
    origin = f"{scheme}://{host}" + (f":{explicit}" if explicit not in (None, default) else "")
    if value not in (origin, origin + "/"):
        return None
    if scheme == "http" and host != "127.0.0.1":
        return None
    return origin


def station_config(env: Mapping[str, str]) -> StationConfig:
    station_id, origin, token = (
        env.get("UPTIME_HMI_STATION_ID"),
        env.get("UPTIME_HMI_HUB_URL"),
        env.get("UPTIME_HMI_STATION_TOKEN"),
    )
    if station_id is not None and not is_safe_id(station_id):
        raise ValueError("Invalid UPTIME_HMI_STATION_ID")
    directory = os.path.join("data", "stations", station_id) if station_id else "data"
    sync = None
    if origin is not None or token is not None:
        if not station_id or not origin or not valid_secret(token):
            raise ValueError(
                "Sync requires UPTIME_HMI_STATION_ID, UPTIME_HMI_HUB_URL and a 32–128 character "
                "UPTIME_HMI_STATION_TOKEN"
            )
        canonical = _origin(origin)
        if canonical is None:
            raise ValueError("Use a canonical HTTPS hub origin (HTTP only for 127.0.0.1)")
        sync = Destination(station_id, canonical, token)  # type: ignore[arg-type]
    return StationConfig(directory, station_id, sync)


@dataclass(frozen=True)
class HubConfig:
    host: str
    port: int
    cert: str | None
    key: str | None
    password: str
    tokens: dict[str, str]


def hub_config(env: Mapping[str, str]) -> HubConfig:
    host = env.get("UPTIME_HMI_HUB_HOST") or "127.0.0.1"
    raw_port = env.get("UPTIME_HMI_HUB_PORT") or "4179"
    cert, key = env.get("UPTIME_HMI_HUB_CERT"), env.get("UPTIME_HMI_HUB_KEY")
    password = env.get("UPTIME_HMI_HUB_PASSWORD")
    try:
        ipaddress.IPv4Address(host)
        port = float(raw_port)
    except ValueError:
        port = -1
    if host == "0.0.0.0" or port == -1 or not wire.is_integer(port) or not 1 <= port <= 65535:
        raise ValueError("Provide a specific hub IPv4 address and valid port")
    if (host != "127.0.0.1" or cert or key) and not (cert and key):
        raise ValueError("LAN mode requires UPTIME_HMI_HUB_CERT and UPTIME_HMI_HUB_KEY")
    if not valid_secret(password):
        raise ValueError("Set a 32–128 character UPTIME_HMI_HUB_PASSWORD")
    try:
        raw = wire.loads(env.get("UPTIME_HMI_HUB_TOKENS") or "")
    except ValueError:
        raise ValueError("Set UPTIME_HMI_HUB_TOKENS to a JSON object") from None
    if not isinstance(raw, dict):
        raise ValueError("Expected a station token map")
    tokens: dict[str, str] = {}
    used = {password}
    for station, token in raw.items():
        if not is_safe_id(station) or not valid_secret(token) or token in used:
            raise ValueError("Use valid station IDs and unique 32–128 character station tokens")
        tokens[station] = token
        used.add(token)
    if not tokens:
        raise ValueError("No stations configured")
    return HubConfig(host, int(port), cert, key, password, tokens)  # type: ignore[arg-type]

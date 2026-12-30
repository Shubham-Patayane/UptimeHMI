"""Starting this PC while the server is off: it goes on with the projects it keeps a copy of."""

import contextlib
import ssl
from pathlib import Path
from typing import Any

from station.client import pairing


def _file(base: Path, host: str, port: int) -> Path:
    return base / "client" / "servers" / f"{host}_{port}.der"


def keep_authority(base: Path, host: str, port: int, authority: bytes) -> None:
    """Remember a trusted server's certificate, so this PC recognises it when it comes back."""
    file = _file(base, host, port)
    with contextlib.suppress(OSError):
        file.parent.mkdir(parents=True, exist_ok=True)
        file.write_bytes(authority)


def kept_authority(
    base: Path, settings: dict[str, Any], host: str, port: int, error: Exception
) -> bytes | None:
    """The certificate of a trusted server that does not answer now.

    None for a server that did answer but is not the one this PC trusts: that is never "off"."""
    if not isinstance(error, OSError) or isinstance(error, ssl.SSLError):
        return None
    try:
        authority = _file(base, host, port).read_bytes()
    except OSError:
        return None
    pinned = settings.get("pinned", {}).get(f"{host}:{port}")
    return authority if pinned == pairing.fingerprint(authority) else None

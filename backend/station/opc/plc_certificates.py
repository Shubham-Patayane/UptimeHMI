"""Which certificate belongs to which PLC of a project.

Trust itself is the list in `trusted/certs`, as everywhere in OPC UA. These files only remember, by
address, the certificate a PLC showed last and the one an administrator imported for it, so the page can
show each PLC with its own certificate.
"""

import hashlib
from pathlib import Path
from typing import Any

from station.opc.certs import fingerprint

_SHOWN, _IMPORTED = "shown", "imported"


def _file(root: Path, kind: str, address: str) -> Path:
    return root / kind / f"{hashlib.sha256(address.encode()).hexdigest()[:20]}.der"


def _read(root: Path, kind: str, address: str) -> bytes | None:
    try:
        return _file(root, kind, address).read_bytes()
    except OSError:
        return None


def _keep(root: Path, kind: str, address: str, der: bytes) -> None:
    if _read(root, kind, address) != der:
        file = _file(root, kind, address)
        file.parent.mkdir(parents=True, exist_ok=True)
        file.write_bytes(der)


def showed(root: Path, address: str, der: bytes) -> None:
    """The PLC at `address` presented this certificate."""
    _keep(root, _SHOWN, address, der)


def imported(root: Path, address: str, der: bytes) -> None:
    """An administrator chose this file for the PLC at `address`."""
    _keep(root, _IMPORTED, address, der)


def accept(root: Path, address: str, key: str) -> None:
    """The administrator trusts `key`. When this PLC shows it, an older imported file no longer counts."""
    shown = _read(root, _SHOWN, address)
    if shown and fingerprint(shown) == key:
        _file(root, _IMPORTED, address).unlink(missing_ok=True)


def forget(root: Path, address: str) -> None:
    for kind in (_SHOWN, _IMPORTED):
        _file(root, kind, address).unlink(missing_ok=True)


def certificate_of(root: Path, address: str, trusted: set[str]) -> dict[str, Any] | None:
    """The certificate of one PLC and whether it is trusted. What the PLC shows counts more than a file;
    `differs` says that it is not the imported one."""
    shown, given = (_read(root, kind, address) for kind in (_SHOWN, _IMPORTED))
    der = shown or given
    if der is None:
        return None
    return {
        "der": der,
        "trusted": fingerprint(der) in trusted,
        "shown": shown is not None,
        "differs": bool(shown and given and shown != given),
    }

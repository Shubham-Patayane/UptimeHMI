"""Read OPC UA server certificates from PEM or DER."""

import hashlib
from pathlib import Path

from cryptography import x509
from cryptography.hazmat.primitives.serialization import Encoding


def _first_certificate(der: bytes) -> bytes:
    """Servers may send a certificate chain; the leaf is the first DER SEQUENCE."""
    return der[: int.from_bytes(der[2:4], "big") + 4]


def _as_der(content: bytes) -> bytes:
    if content.lstrip().startswith(b"-----BEGIN"):
        return x509.load_pem_x509_certificate(content).public_bytes(Encoding.DER)
    return content


def fingerprint(der: bytes) -> str:
    text = hashlib.sha256(der).hexdigest().upper()
    return ":".join(text[i : i + 2] for i in range(0, len(text), 2))


def certificates(folder: Path) -> dict[str, tuple[Path, bytes]]:
    """Fingerprint -> file and content of every readable certificate in a folder."""
    found = {}
    if folder.is_dir():
        for file in sorted(folder.iterdir()):
            try:
                der = _as_der(file.read_bytes())
                x509.load_der_x509_certificate(_first_certificate(der))
            except OSError, ValueError:
                continue
            found[fingerprint(der)] = (file, der)
    return found

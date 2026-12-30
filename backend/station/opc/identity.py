"""This station's own OPC UA certificate, and its sign-in for each PLC.

Both live in the station's `opc-client` folder:

    own/certs/client_certificate.der   what the PLC must trust
    own/private/private_key.pem        never leaves this PC
    logins.json                        address -> user name and password

A certificate stays the same until somebody replaces it on purpose, because a PLC that trusts the old
one refuses a new one.
"""

import contextlib
import json
import os
import socket
import tempfile
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from asyncua.crypto.cert_gen import generate_private_key, generate_self_signed_app_certificate
from cryptography import x509
from cryptography.hazmat.primitives.asymmetric.rsa import RSAPrivateKey
from cryptography.hazmat.primitives.serialization import (
    Encoding,
    NoEncryption,
    PrivateFormat,
    PublicFormat,
    load_der_private_key,
    load_pem_private_key,
)
from cryptography.x509.oid import ExtendedKeyUsageOID

from station.core.wire import InputError, has_control
from station.opc.certs import _as_der

APPLICATION_URI = "urn:uptimehmi:station"
# PLCs run for many years, and a new certificate means a visit to each of them.
VALID_DAYS = 3650
LOGIN_LIMIT = 128


def certificate_file(root: Path) -> Path:
    return root / "own" / "certs" / "client_certificate.der"


def key_file(root: Path) -> Path:
    return root / "own" / "private" / "private_key.pem"


def _replace(file: Path, content: bytes) -> None:
    file.parent.mkdir(parents=True, exist_ok=True)
    # mkstemp makes the file readable for this user only.
    handle, temporary = tempfile.mkstemp(prefix=".new-", dir=file.parent)
    try:
        with os.fdopen(handle, "wb") as out:
            out.write(content)
        os.replace(temporary, file)
    except BaseException:
        with contextlib.suppress(OSError):
            os.unlink(temporary)
        raise


def _store(root: Path, certificate: x509.Certificate, key: RSAPrivateKey) -> None:
    _replace(key_file(root), key.private_bytes(Encoding.PEM, PrivateFormat.PKCS8, NoEncryption()))
    _replace(certificate_file(root), certificate.public_bytes(Encoding.DER))


def create(root: Path) -> None:
    """Make a new certificate and key. Every PLC must trust the new one before it connects again."""
    key = generate_private_key()
    host = socket.gethostname()
    names: list[x509.GeneralName] = [x509.UniformResourceIdentifier(APPLICATION_URI)]
    with contextlib.suppress(ValueError):  # A PC name outside ASCII is left out.
        names.append(x509.DNSName(host))
    certificate = generate_self_signed_app_certificate(
        key, "UptimeHmi", {}, names, [ExtendedKeyUsageOID.CLIENT_AUTH], days=VALID_DAYS
    )
    _store(root, certificate, key)


def ensure(root: Path) -> None:
    if not certificate_file(root).is_file() or not key_file(root).is_file():
        create(root)


def load(root: Path) -> x509.Certificate | None:
    try:
        return x509.load_der_x509_certificate(certificate_file(root).read_bytes())
    except OSError, ValueError:
        return None


def application_uri(root: Path) -> str:
    """The PLC compares this with the certificate, so an installed one brings its own."""
    held = load(root)
    return (_uri(held) if held else None) or APPLICATION_URI


def _uri(certificate: x509.Certificate) -> str | None:
    try:
        names = certificate.extensions.get_extension_for_class(x509.SubjectAlternativeName).value
    except x509.ExtensionNotFound, ValueError:
        return None
    return next(iter(names.get_values_for_type(x509.UniformResourceIdentifier)), None)


def read_certificate(content: bytes) -> bytes:
    """A certificate file in the usual formats (.der, .cer, .crt, .pem) as DER."""
    try:
        der = _as_der(content)
        x509.load_der_x509_certificate(der)
    except ValueError:
        raise InputError(
            "This file is not a certificate. Use a .der, .cer, .crt or .pem file."
        ) from None
    return der


def install(root: Path, certificate: bytes, key: bytes, password: str = "") -> None:
    """Use a certificate made elsewhere, for example by the plant's own authority."""
    found = x509.load_der_x509_certificate(read_certificate(certificate))
    secret = password.encode() or None
    try:
        pem = key.lstrip().startswith(b"-----BEGIN")
        private = (load_pem_private_key if pem else load_der_private_key)(key, secret)
    except TypeError:
        problem = "This key has no password" if secret else "This key needs its password"
        raise InputError(problem) from None
    except ValueError:
        raise InputError("Cannot read the private key. Check the file and its password.") from None
    if not isinstance(private, RSAPrivateKey) or private.key_size < 2048:
        raise InputError("Use an RSA key of at least 2048 bits")
    public = (Encoding.DER, PublicFormat.SubjectPublicKeyInfo)
    if private.public_key().public_bytes(*public) != found.public_key().public_bytes(*public):
        raise InputError("The private key does not belong to this certificate")
    if found.not_valid_after_utc <= datetime.now(UTC):
        raise InputError("This certificate has expired")
    if not _uri(found):
        raise InputError(
            "This certificate has no application URI. OPC UA needs one, for example"
            f" {APPLICATION_URI}, as a subject alternative name."
        )
    _store(root, found, private)


# --- sign-in per PLC ------------------------------------------------------------------------------


def logins(root: Path) -> dict[str, dict[str, str]]:
    """Address -> `name` and `password`. An address without an entry is used without signing in."""
    try:
        held = json.loads((root / "logins.json").read_text(encoding="utf-8"))
    except OSError, ValueError:
        return {}
    if not isinstance(held, dict):
        return {}
    return {
        url: {"name": item["name"], "password": item["password"]}
        for url, item in held.items()
        if isinstance(item, dict)
        and isinstance(item.get("name"), str)
        and isinstance(item.get("password"), str)
    }


def parse_login(name: Any, password: Any) -> dict[str, str]:
    if (
        not isinstance(name, str)
        or not name.strip()
        or len(name) > LOGIN_LIMIT
        or has_control(name)
    ):
        raise InputError("Enter the user name the PLC knows")
    if not isinstance(password, str) or len(password) > LOGIN_LIMIT:
        raise InputError(f"Use a password of up to {LOGIN_LIMIT} characters")
    return {"name": name.strip(), "password": password}


def save_logins(root: Path, changed: dict[str, dict[str, str] | None]) -> bool:
    """Set or, with None, remove the sign-in of some addresses. Returns whether anything changed."""
    held = logins(root)
    following = {url: item for url, item in {**held, **changed}.items() if item}
    if following == held:
        return False
    _replace(root / "logins.json", json.dumps(following, indent=2).encode())
    return True

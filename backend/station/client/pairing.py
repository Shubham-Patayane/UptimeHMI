"""Server identity, LAN discovery and first-connect trust for the server/client launcher.

The server keeps its own certificate authority, limited by name constraints to the server's
address, and issues its HTTPS certificate from it. A client shows the authority's fingerprint
once; after the operator confirms it matches the server screen, the client trusts that
authority and pins it, so a different server at the same address is refused.
"""

import contextlib
import datetime
import hashlib
import ipaddress
import json
import os
import socket
import ssl
import subprocess
import sys
import threading
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from pathlib import Path

from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.x509.oid import ExtendedKeyUsageOID, NameOID

DISCOVERY_PORT = 4189
_PROBE = b"UPTIMEHMI?"
_CA_YEARS = 10
_LEAF_DAYS = 397
_RENEW_DAYS = 30


def fingerprint(der: bytes) -> str:
    digest = hashlib.sha256(der).hexdigest().upper()
    return ":".join(digest[i : i + 4] for i in range(0, len(digest), 4))


def lan_addresses() -> list[str]:
    found: set[str] = set()
    with contextlib.suppress(OSError):
        for info in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET):
            found.add(str(info[4][0]))
    with contextlib.suppress(OSError), socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as probe:
        probe.connect(("10.255.255.255", 1))
        found.add(probe.getsockname()[0])
    return sorted(ip for ip in found if not ip.startswith(("127.", "169.254.")) and ip != "0.0.0.0")


@dataclass(frozen=True)
class ServerIdentity:
    certificate: Path
    key: Path
    authority: Path

    @property
    def authority_fingerprint(self) -> str:
        return fingerprint(
            x509.load_pem_x509_certificate(self.authority.read_bytes()).public_bytes(
                serialization.Encoding.DER
            )
        )


def _now() -> datetime.datetime:
    return datetime.datetime.now(datetime.UTC)


def _private(path: Path, data: bytes) -> None:
    path.write_bytes(data)
    with contextlib.suppress(OSError):
        os.chmod(path, 0o600)


def _key_pem(key: ec.EllipticCurvePrivateKey) -> bytes:
    return key.private_bytes(
        serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8, serialization.NoEncryption()
    )


def _names(host: str) -> list[x509.GeneralName]:
    return [x509.IPAddress(ipaddress.IPv4Address(host))]


def server_identity(folder: Path, host: str) -> ServerIdentity:
    """Create the authority once; (re)issue the HTTPS certificate when missing, expiring or moved."""
    folder.mkdir(parents=True, exist_ok=True)
    ca_cert, ca_key = folder / "authority.pem", folder / "authority.key"
    cert_file, key_file = folder / "server.pem", folder / "server.key"
    if not ca_cert.is_file() or not ca_key.is_file():
        key = ec.generate_private_key(ec.SECP256R1())
        name = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, f"UptimeHmi server {host}")])
        authority = (
            x509.CertificateBuilder()
            .subject_name(name)
            .issuer_name(name)
            .public_key(key.public_key())
            .serial_number(x509.random_serial_number())
            .not_valid_before(_now() - datetime.timedelta(minutes=5))
            .not_valid_after(_now() + datetime.timedelta(days=365 * _CA_YEARS))
            .add_extension(x509.BasicConstraints(ca=True, path_length=0), critical=True)
            .add_extension(
                x509.KeyUsage(
                    digital_signature=False,
                    content_commitment=False,
                    key_encipherment=False,
                    data_encipherment=False,
                    key_agreement=False,
                    key_cert_sign=True,
                    crl_sign=True,
                    encipher_only=False,
                    decipher_only=False,
                ),
                critical=True,
            )
            # The authority can only ever vouch for this server's address.
            .add_extension(
                x509.NameConstraints(
                    permitted_subtrees=[x509.IPAddress(ipaddress.IPv4Network(f"{host}/32"))],
                    excluded_subtrees=None,
                ),
                critical=True,
            )
            .add_extension(
                x509.SubjectKeyIdentifier.from_public_key(key.public_key()), critical=False
            )
            .sign(key, hashes.SHA256())
        )
        _private(ca_key, _key_pem(key))
        ca_cert.write_bytes(authority.public_bytes(serialization.Encoding.PEM))
    authority = x509.load_pem_x509_certificate(ca_cert.read_bytes())
    permitted = (
        authority.extensions.get_extension_for_class(x509.NameConstraints).value.permitted_subtrees
        or []
    )
    if x509.IPAddress(ipaddress.IPv4Network(f"{host}/32")) not in permitted:
        raise ValueError(
            f"This server's certificate authority is for another address. "
            f"Delete {folder} to create a new one, then pair every client again."
        )
    if _needs_certificate(cert_file, key_file, host):
        authority_key = serialization.load_pem_private_key(ca_key.read_bytes(), None)
        assert isinstance(authority_key, ec.EllipticCurvePrivateKey)
        key = ec.generate_private_key(ec.SECP256R1())
        leaf = (
            x509.CertificateBuilder()
            .subject_name(x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, host)]))
            .issuer_name(authority.subject)
            .public_key(key.public_key())
            .serial_number(x509.random_serial_number())
            .not_valid_before(_now() - datetime.timedelta(minutes=5))
            .not_valid_after(_now() + datetime.timedelta(days=_LEAF_DAYS))
            .add_extension(x509.BasicConstraints(ca=False, path_length=None), critical=True)
            .add_extension(
                x509.KeyUsage(
                    digital_signature=True,
                    content_commitment=False,
                    key_encipherment=False,
                    data_encipherment=False,
                    key_agreement=False,
                    key_cert_sign=False,
                    crl_sign=False,
                    encipher_only=False,
                    decipher_only=False,
                ),
                critical=True,
            )
            .add_extension(x509.ExtendedKeyUsage([ExtendedKeyUsageOID.SERVER_AUTH]), critical=False)
            .add_extension(x509.SubjectAlternativeName(_names(host)), critical=False)
            .add_extension(
                x509.AuthorityKeyIdentifier.from_issuer_public_key(authority_key.public_key()),
                critical=False,
            )
            .sign(authority_key, hashes.SHA256())
        )
        _private(key_file, _key_pem(key))
        # Serve the chain so a client can read the authority during pairing.
        cert_file.write_bytes(leaf.public_bytes(serialization.Encoding.PEM) + ca_cert.read_bytes())
    return ServerIdentity(cert_file, key_file, ca_cert)


def _needs_certificate(cert_file: Path, key_file: Path, host: str) -> bool:
    if not cert_file.is_file() or not key_file.is_file():
        return True
    try:
        leaf = x509.load_pem_x509_certificate(cert_file.read_bytes())
        addresses = leaf.extensions.get_extension_for_class(
            x509.SubjectAlternativeName
        ).value.get_values_for_type(x509.IPAddress)
    except ValueError, x509.ExtensionNotFound:
        return True
    return ipaddress.IPv4Address(
        host
    ) not in addresses or leaf.not_valid_after_utc - _now() < datetime.timedelta(days=_RENEW_DAYS)


def serve_discovery(announcement: dict[str, object], port: int = DISCOVERY_PORT) -> socket.socket:
    """Answer LAN probes with the server's address and authority fingerprint."""
    listener = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    listener.bind(("0.0.0.0", port))
    reply = json.dumps(announcement).encode()

    def answer() -> None:
        with contextlib.suppress(OSError):
            while True:
                data, sender = listener.recvfrom(64)
                if data == _PROBE:
                    listener.sendto(reply, sender)

    threading.Thread(target=answer, daemon=True).start()
    return listener


def neighbourhoods(addresses: list[str]) -> list[ipaddress.IPv4Network]:
    """The /24 around each address: the standard library cannot read netmasks, and most LANs are /24."""
    return sorted({ipaddress.IPv4Network(f"{ip}/24", strict=False) for ip in addresses})


def broadcast_targets(addresses: list[str]) -> list[str]:
    # Windows sends 255.255.255.255 out of one adapter only; a directed broadcast leaves through its own.
    return ["255.255.255.255", *(str(net.broadcast_address) for net in neighbourhoods(addresses))]


def discover(
    timeout: float = 1.5, port: int = DISCOVERY_PORT, target: str | None = None
) -> list[dict]:
    found: dict[tuple[str, int], dict] = {}
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as probe:
        probe.setsockopt(socket.SOL_SOCKET, socket.SO_BROADCAST, 1)
        probe.settimeout(timeout)
        for destination in [target] if target else broadcast_targets(lan_addresses()):
            with contextlib.suppress(OSError):
                probe.sendto(_PROBE, (destination, port))
        with contextlib.suppress(OSError):
            while True:
                data, _ = probe.recvfrom(4096)
                with contextlib.suppress(ValueError, TypeError, KeyError):
                    item = json.loads(data)
                    key = (str(item["host"]), int(item["port"]))
                    found[key] = {
                        "name": str(item["name"]),
                        "host": key[0],
                        "port": key[1],
                        "authority": str(item["authority"]),
                    }
    return list(found.values())


def _uptime_hmi_server(host: str, port: int, timeout: float) -> dict | None:
    try:
        with socket.create_connection((host, port), timeout):
            pass
        authority = x509.load_der_x509_certificate(fetch_authority(host, port, timeout=3))
    except OSError, ValueError:
        return None
    names = authority.subject.get_attributes_for_oid(NameOID.COMMON_NAME)
    if not names or not str(names[0].value).startswith("UptimeHmi server"):
        return None
    der = authority.public_bytes(serialization.Encoding.DER)
    return {"name": str(names[0].value), "host": host, "port": port, "authority": fingerprint(der)}


def sweep(addresses: list[str], port: int, timeout: float = 0.5) -> list[dict]:
    """Try the server port on every neighbour, for networks that drop broadcasts but pass TCP."""
    hosts = [str(host) for net in neighbourhoods(addresses) for host in net.hosts()]
    with ThreadPoolExecutor(max_workers=128) as pool:
        return [
            item
            for item in pool.map(lambda host: _uptime_hmi_server(host, port, timeout), hosts)
            if item
        ]


def fetch_authority(host: str, port: int, timeout: float = 5) -> bytes:
    """Read the server's authority certificate (DER) without trusting it yet."""
    context = ssl.create_default_context()
    context.check_hostname = False
    context.verify_mode = ssl.CERT_NONE
    with socket.create_connection((host, port), timeout) as raw, context.wrap_socket(raw) as tls:
        chain = tls.get_unverified_chain()
    if len(chain) < 2:
        raise ValueError("This server did not present an UptimeHMI certificate authority")
    return chain[-1]


def verify_trusted(host: str, port: int, authority_der: bytes, timeout: float = 5) -> None:
    """Connect again with full verification against the pinned authority only."""
    context = ssl.create_default_context(cadata=authority_der)
    with (
        socket.create_connection((host, port), timeout) as raw,
        context.wrap_socket(raw, server_hostname=host),
    ):
        pass


def trust_on_windows(authority_der: bytes, folder: Path) -> None:
    """Add the authority to the current user's trusted roots; Windows asks the user to confirm."""
    if sys.platform != "win32":
        raise OSError("Automatic trust is only available on Windows")
    folder.mkdir(parents=True, exist_ok=True)
    path = folder / "server-authority.cer"
    path.write_bytes(authority_der)
    result = subprocess.run(
        ["certutil", "-user", "-addstore", "Root", str(path)],
        capture_output=True,
        text=True,
        check=False,
        creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
    )
    if result.returncode != 0:
        raise OSError(
            "Windows did not add the server certificate. Choose Yes in the security prompt."
        )

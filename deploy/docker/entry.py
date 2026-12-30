"""Start the projects server in Docker.

UptimeHMI refuses 0.0.0.0 and requires accounts plus TLS on any address other than 127.0.0.1.
This entry picks the container IPv4, writes a local certificate when none is mounted, and then
starts the projects server. SQLite stays the default store.
"""

from __future__ import annotations

import ipaddress
import os
import socket
from datetime import UTC, datetime, timedelta
from pathlib import Path


def container_ipv4() -> str:
    held = os.environ.get("UPTIME_HMI_HOST", "").strip()
    if held:
        return held
    probe = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        probe.connect(("1.1.1.1", 80))
        host = probe.getsockname()[0]
    except OSError:
        host = socket.gethostbyname(socket.gethostname())
    finally:
        probe.close()
    ipaddress.IPv4Address(host)
    if host in ("0.0.0.0", "127.0.0.1"):
        raise SystemExit("Docker needs a container IPv4 address other than loopback")
    return host


def ensure_tls(folder: Path, host: str) -> tuple[Path, Path]:
    cert = (
        Path(os.environ["UPTIME_HMI_CERT"])
        if os.environ.get("UPTIME_HMI_CERT")
        else folder / "server.pem"
    )
    key = (
        Path(os.environ["UPTIME_HMI_KEY"])
        if os.environ.get("UPTIME_HMI_KEY")
        else folder / "server.key"
    )
    if cert.is_file() and key.is_file():
        return cert, key
    folder.mkdir(parents=True, exist_ok=True)
    try:
        from cryptography import x509
        from cryptography.hazmat.primitives import hashes, serialization
        from cryptography.hazmat.primitives.asymmetric import ec
        from cryptography.x509.oid import NameOID
    except ImportError as error:
        raise SystemExit("cryptography is required to create a Docker certificate") from error
    private = ec.generate_private_key(ec.SECP256R1())
    name = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, "UptimeHMI Docker")])
    now = datetime.now(UTC)
    names: list[x509.GeneralName] = [x509.IPAddress(ipaddress.IPv4Address(host))]
    if host != "127.0.0.1":
        names.append(x509.IPAddress(ipaddress.IPv4Address("127.0.0.1")))
    names.append(x509.DNSName("localhost"))
    built = (
        x509.CertificateBuilder()
        .subject_name(name)
        .issuer_name(name)
        .public_key(private.public_key())
        .serial_number(x509.random_serial_number())
        .not_valid_before(now - timedelta(minutes=1))
        .not_valid_after(now + timedelta(days=397))
        .add_extension(x509.SubjectAlternativeName(names), critical=False)
        .sign(private, hashes.SHA256())
    )
    key.write_bytes(
        private.private_bytes(
            serialization.Encoding.PEM,
            serialization.PrivateFormat.PKCS8,
            serialization.NoEncryption(),
        )
    )
    cert.write_bytes(built.public_bytes(serialization.Encoding.PEM))
    return cert, key


def main() -> None:
    Path("data").mkdir(parents=True, exist_ok=True)
    if not os.environ.get("UPTIME_HMI_ACCOUNTS"):
        raise SystemExit("Set UPTIME_HMI_ACCOUNTS before starting the Docker projects server")
    host = container_ipv4()
    cert, key = ensure_tls(Path("data") / "tls", host)
    os.environ["UPTIME_HMI_HOST"] = host
    os.environ["UPTIME_HMI_CERT"] = str(cert)
    os.environ["UPTIME_HMI_KEY"] = str(key)
    os.environ.setdefault("UPTIME_HMI_PROJECTS_PORT", "4188")
    from station.cli import projects

    projects()


if __name__ == "__main__":
    main()

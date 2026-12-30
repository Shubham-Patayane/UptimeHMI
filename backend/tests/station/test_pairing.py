import ipaddress
import socket
import ssl
import threading

import pytest
from cryptography import x509
from cryptography.hazmat.primitives import serialization
from cryptography.x509.verification import PolicyBuilder, Store

from station.client import pairing

HOST = "127.0.0.1"


def _der(path):
    return x509.load_pem_x509_certificate(path.read_bytes()).public_bytes(
        serialization.Encoding.DER
    )


def _tls_server(identity):
    context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    context.load_cert_chain(identity.certificate, identity.key)
    listener = socket.create_server((HOST, 0))

    def serve():
        while True:
            try:
                raw, _ = listener.accept()
            except OSError:
                return
            try:
                with context.wrap_socket(raw, server_side=True) as tls:
                    tls.recv(1)
            except OSError, ssl.SSLError:
                pass

    threading.Thread(target=serve, daemon=True).start()
    return listener


def test_server_certificate_chains_to_an_authority_limited_to_the_server_address(tmp_path):
    identity = pairing.server_identity(tmp_path, HOST)
    authority = x509.load_pem_x509_certificate(identity.authority.read_bytes())
    leaf = x509.load_pem_x509_certificate(identity.certificate.read_bytes())
    verifier = (
        PolicyBuilder()
        .store(Store([authority]))
        .build_server_verifier(x509.IPAddress(ipaddress.IPv4Address(HOST)))
    )
    verifier.verify(leaf, [])
    constraints = authority.extensions.get_extension_for_class(x509.NameConstraints)
    assert constraints.critical
    assert constraints.value.permitted_subtrees == [
        x509.IPAddress(ipaddress.IPv4Network(f"{HOST}/32"))
    ]

    before = identity.certificate.read_bytes()
    assert pairing.server_identity(tmp_path, HOST).certificate.read_bytes() == before
    with pytest.raises(ValueError, match="another address"):
        pairing.server_identity(tmp_path, "10.0.0.9")


def test_client_reads_pins_and_then_strictly_verifies_the_server_authority(tmp_path):
    identity = pairing.server_identity(tmp_path / "server", HOST)
    listener = _tls_server(identity)
    port = listener.getsockname()[1]
    try:
        authority = pairing.fetch_authority(HOST, port)
        assert authority == _der(identity.authority)
        assert pairing.fingerprint(authority) == identity.authority_fingerprint
        pairing.verify_trusted(HOST, port, authority)

        stranger = pairing.server_identity(tmp_path / "other", HOST)
        with pytest.raises(ssl.SSLCertVerificationError):
            pairing.verify_trusted(HOST, port, _der(stranger.authority))
    finally:
        listener.close()


def test_discovery_also_broadcasts_on_each_adapters_own_subnet():
    assert pairing.broadcast_targets(["192.168.0.103", "10.1.2.3", "192.168.0.7"]) == [
        "255.255.255.255",
        "10.1.2.255",
        "192.168.0.255",
    ]


def test_sweep_finds_a_server_by_its_https_port_when_broadcasts_are_dropped(tmp_path):
    identity = pairing.server_identity(tmp_path, HOST)
    listener = _tls_server(identity)
    port = listener.getsockname()[1]
    try:
        assert pairing.sweep([HOST], port, timeout=0.2) == [
            {
                "name": f"UptimeHmi server {HOST}",
                "host": HOST,
                "port": port,
                "authority": identity.authority_fingerprint,
            }
        ]
    finally:
        listener.close()


def test_clients_discover_servers_announcing_their_address_and_fingerprint():
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as spare:
        spare.bind((HOST, 0))
        port = spare.getsockname()[1]
    announcement = {
        "name": "plant-server",
        "host": "192.168.1.20",
        "port": 4188,
        "authority": "AB12",
    }
    listener = pairing.serve_discovery(announcement, port)
    try:
        assert pairing.discover(timeout=1, port=port, target=HOST) == [announcement]
    finally:
        listener.close()

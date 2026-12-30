"""PLCs that ask for a user name, and this station's own certificate, all from the page."""

import base64
import json
import socket
from datetime import UTC, datetime, timedelta

import pytest
from cryptography import x509
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.asymmetric import rsa
from cryptography.hazmat.primitives.serialization import (
    BestAvailableEncryption,
    Encoding,
    NoEncryption,
    PrivateFormat,
)
from cryptography.x509.oid import NameOID

from simulators.opcua.server import DemoServer
from station.client.simulated import SimulatedPlcs
from station.core.wire import InputError
from station.opc import identity
from station.server.projects import create_projects_app
from tests.station.conftest import Loop, Served, spare_port, wait_for
from tests.station.plc_tags import SETPOINT

URL = "opc.tcp://192.168.0.5:4840"


def made_elsewhere(uri="urn:plant:hmi-7", days=30, key_size=2048):
    """A certificate and key as a plant's own authority would hand them over."""
    key = rsa.generate_private_key(public_exponent=65537, key_size=key_size)
    name = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, "Plant HMI 7")])
    end = datetime.now(UTC) + timedelta(days=days)
    builder = (
        x509.CertificateBuilder()
        .subject_name(name)
        .issuer_name(name)
        .public_key(key.public_key())
        .serial_number(x509.random_serial_number())
        .not_valid_before(end - timedelta(days=60))
        .not_valid_after(end)
    )
    if uri:
        names = x509.SubjectAlternativeName([x509.UniformResourceIdentifier(uri)])
        builder = builder.add_extension(names, critical=False)
    return builder.sign(key, hashes.SHA256()), key


def pem_key(key, password=None):
    lock = BestAvailableEncryption(password) if password else NoEncryption()
    return key.private_bytes(Encoding.PEM, PrivateFormat.PKCS8, lock)


# --- the files ------------------------------------------------------------------------------------


def test_the_own_certificate_stays_until_somebody_replaces_it(tmp_path):
    assert identity.load(tmp_path) is None
    identity.ensure(tmp_path)
    first = identity.load(tmp_path)
    assert first.not_valid_after_utc > datetime.now(UTC) + timedelta(days=9 * 365)
    assert identity.application_uri(tmp_path) == identity.APPLICATION_URI
    identity.ensure(tmp_path)
    assert identity.load(tmp_path) == first
    identity.create(tmp_path)
    assert identity.load(tmp_path) != first


def test_a_certificate_made_elsewhere_can_be_installed(tmp_path):
    certificate, key = made_elsewhere()
    pem = certificate.public_bytes(Encoding.PEM)
    identity.install(tmp_path, pem, pem_key(key, b"secret"), "secret")
    assert identity.load(tmp_path) == certificate
    assert identity.application_uri(tmp_path) == "urn:plant:hmi-7"
    der_key = key.private_bytes(Encoding.DER, PrivateFormat.PKCS8, NoEncryption())
    identity.install(tmp_path, certificate.public_bytes(Encoding.DER), der_key)


def test_an_unusable_certificate_changes_nothing(tmp_path):
    identity.create(tmp_path)
    before = identity.load(tmp_path)
    certificate, key = made_elsewhere()
    other = made_elsewhere()[1]
    pem = certificate.public_bytes(Encoding.PEM)
    old, old_key = made_elsewhere(days=-1)
    bare, bare_key = made_elsewhere(uri=None)
    for content, private, password, reason in (
        (b"hello", pem_key(key), "", "not a certificate"),
        (pem, b"hello", "", "Cannot read the private key"),
        (pem, pem_key(key, b"secret"), "", "needs its password"),
        (pem, pem_key(key, b"secret"), "wrong", "Cannot read the private key"),
        (pem, pem_key(key), "secret", "has no password"),
        (pem, pem_key(other), "", "does not belong"),
        (old.public_bytes(Encoding.PEM), pem_key(old_key), "", "expired"),
        (bare.public_bytes(Encoding.PEM), pem_key(bare_key), "", "application URI"),
    ):
        with pytest.raises(InputError, match=reason):
            identity.install(tmp_path, content, private, password)
    assert identity.load(tmp_path) == before


def test_sign_ins_are_kept_per_address(tmp_path):
    login = identity.parse_login(" hmi ", "pass word")
    assert login == {"name": "hmi", "password": "pass word"}
    assert identity.save_logins(tmp_path, {URL: login, "opc.tcp://b:1": None})
    assert not identity.save_logins(tmp_path, {URL: login})
    assert identity.logins(tmp_path) == {URL: login}
    assert identity.save_logins(tmp_path, {URL: None}) and identity.logins(tmp_path) == {}
    for name, password in (("", "x"), ("a\nb", "x"), ("a" * 129, "x"), ("a", None)):
        with pytest.raises(InputError):
            identity.parse_login(name, password)
    (tmp_path / "logins.json").write_text("not json", encoding="utf-8")
    assert identity.logins(tmp_path) == {}


# --- the page -------------------------------------------------------------------------------------


@pytest.fixture
def host(tmp_path):
    served = Served(create_projects_app(tmp_path / "projects"))
    served.post("/api/projects", {"action": "create", "id": "line", "name": "Line"})
    yield served
    served.close()


def _some(items):
    assert items


def decide(host, **body):
    return host.post("/api/plc-access/line", body)


def upload(content):
    return base64.b64encode(content).decode()


def test_certificates_are_created_and_installed_from_the_page(host):
    assert host.get("/api/plc-access/line").json()["own"] is None
    created = decide(host, action="create-certificate").json()["own"]
    assert created["name"] == "UptimeHmi" and created["until"]
    assert host.get("/api/plc-access/line/certificate").status_code == 200

    certificate, key = made_elsewhere()
    files = {
        "certificate": upload(certificate.public_bytes(Encoding.DER)),
        "key": upload(pem_key(key, b"secret")),
    }
    refused = decide(host, action="install-certificate", password="wrong", **files)
    assert refused.status_code == 400 and "private key" in refused.text
    assert host.get("/api/plc-access/line").json()["own"] == created
    installed = decide(host, action="install-certificate", password="secret", **files).json()
    assert installed["own"]["name"] == "Plant HMI 7"
    downloaded = host.get("/api/plc-access/line/certificate").content
    assert downloaded == certificate.public_bytes(Encoding.DER)

    plc = upload(certificate.public_bytes(Encoding.PEM))
    trusted = decide(host, action="add-trusted", certificate=plc).json()["trusted"]
    assert [item["name"] for item in trusted] == ["Plant HMI 7"]
    for bad in (None, "", "%%%", upload(b"hello")):
        assert decide(host, action="add-trusted", certificate=bad).status_code == 400


def test_a_sign_in_needs_an_allowed_address_and_never_comes_back_out(host, tmp_path):
    login = {"action": "login", "url": URL, "name": "hmi", "password": "plc-password"}
    assert decide(host, **login).status_code == 400
    assert decide(host, action="approve", url=URL).status_code == 200
    answer = decide(host, **login)
    address = {"url": URL, "removable": True, "secure": True, "login": "hmi", "certificate": None}
    assert address in answer.json()["addresses"] and "plc-password" not in answer.text
    demo = host.get("/api/plc-access/line").json()["addresses"][0]["url"]
    assert decide(host, **{**login, "url": demo}).status_code == 400
    folder = tmp_path / "projects" / "line" / "opc-client"
    assert identity.logins(folder) == {URL: {"name": "hmi", "password": "plc-password"}}
    # Removing the address forgets its password too.
    assert decide(host, action="withdraw", url=URL).status_code == 200
    assert identity.logins(folder) == {}


def test_a_plc_with_a_password_is_connected_from_the_page(host, tmp_path):
    loop = Loop()
    plc = loop.run(
        DemoServer(spare_port(), tmp_path / "plc", secure=True, login=("hmi", "right")).start()
    )
    try:
        assert decide(host, action="approve", url=plc.endpoint).status_code == 200
        decide(host, action="create-certificate")
        own = host.get("/api/plc-access/line/certificate").content
        (plc.trusted / "station.der").write_bytes(own)
        server = upload(plc.server_der.read_bytes())
        assert decide(host, action="add-trusted", certificate=server).status_code == 200

        def command(make):
            stream = host.events("/projects/line/api/stream")
            config = stream.read("config")
            stream.close()
            body = {"revision": config["revision"], **make(config["project"])}
            assert host.post("/projects/line/api/command", body).status_code == 200

        source = {"endpoint": plc.endpoint, "tags": [SETPOINT]}
        command(lambda project: {"kind": "save", "project": {**project, "opc": source}})
        command(lambda _: {"kind": "opc", "connect": True})

        def shows(text):
            stream = host.events("/projects/line/api/stream")
            try:
                assert text in json.dumps(stream.read("feed"))
            finally:
                stream.close()

        wait_for(lambda: shows("asks for a user name"), 20, 0.5)
        login = {"action": "login", "url": plc.endpoint, "name": "hmi"}
        assert decide(host, **login, password="wrong").status_code == 200
        wait_for(lambda: shows("refused the user name or password"), 20, 0.5)
        assert decide(host, **login, password="right").status_code == 200

        def online():
            [project] = host.get("/api/projects").json()
            assert project["opc"] == "online"

        wait_for(online, 20, 0.5)
        # Signing out ends the session that used the password.
        assert decide(host, action="logout", url=plc.endpoint).status_code == 200
        wait_for(lambda: shows("asks for a user name"), 20, 0.5)
    finally:
        loop.run(plc.stop())
        loop.close()


# --- the first user -------------------------------------------------------------------------------


def test_the_first_user_turns_on_sign_in(tmp_path):
    file = tmp_path / "accounts.json"
    served = Served(create_projects_app(tmp_path / "projects", accounts_file=file))
    try:
        assert served.get("/api/me").json()["local"] is True
        assert served.post("/api/login", {"name": "ada", "password": "x"}).status_code == 404
        user = {"name": "ada", "password": "a-long-enough-password"}
        for wrong in ({"role": "engineer"}, {"role": "admin", "projects": ["line"]}):
            assert served.post("/api/accounts", {**user, **wrong}).status_code == 400
        assert served.get("/api/me").status_code == 200
        assert served.post("/api/accounts", {**user, "role": "admin"}).status_code == 200
        assert served.get("/api/me").status_code == 401
        signed = served.post("/api/login", user)
        assert signed.status_code == 200
        cookie = signed.headers["set-cookie"].split(";")[0]
        assert served.get("/api/me", cookie).json()["role"] == "admin"
        assert served.post("/api/logout", {}, cookie).status_code == 200
        assert served.get("/api/me", cookie).status_code == 401
    finally:
        served.close()
    assert json.loads(file.read_text(encoding="utf-8"))["accounts"]["ada"]["role"] == "admin"


# --- the start window's simulated PLCs ------------------------------------------------------------


def test_a_simulated_plc_can_be_opened_to_other_pcs(tmp_path, monkeypatch):
    monkeypatch.setattr("station.client.pairing.lan_addresses", lambda: ["192.168.0.7"])
    plcs = SimulatedPlcs(tmp_path)
    assert plcs.arguments("plc-heating") == ("--opc-demo", "heating")
    plcs.configure("plc-heating", "10.0.0.1", False)  # Not an address of this PC.
    assert plcs.arguments("plc-heating") == ("--opc-demo", "heating")
    plcs.configure("plc-heating", "192.168.0.7", True)
    plcs.configure("plc-modbus", "192.168.0.7", False)
    shown = SimulatedPlcs(tmp_path).describe()
    login = shown["plc-heating"]["login"]
    assert shown["plc-heating"]["address"] == "opc.tcp://192.168.0.7:4848/uptimehmi"
    assert shown["plc-modbus"]["address"] == "192.168.0.7, port 5020"
    assert plcs.arguments("plc-heating") == (
        *("--opc-demo", "heating", "--secure", "--host", "192.168.0.7"),
        *("--login", f"hmi:{login['password']}"),
    )
    assert plcs.arguments("plc-modbus") == (
        *("--modbus-demo", "--device", "modbus"),
        *("--host", "192.168.0.7"),
    )

    folder = tmp_path / "data" / "opc-demo-heating" / "server"
    (folder / "rejected").mkdir(parents=True)
    der = made_elsewhere()[0].public_bytes(Encoding.DER)
    (folder / "rejected" / "a.der").write_bytes(der)
    [waiting] = plcs.describe()["plc-heating"]["waiting"]
    plcs.trust("plc-heating", waiting)
    assert (folder / "trusted" / "certs" / "a.der").read_bytes() == der
    assert plcs.describe()["plc-heating"]["waiting"] == []


def test_a_simulated_plc_on_the_network_answers_a_server(host, tmp_path):
    """What two PCs do, on one: the PLC listens on this PC's network address."""
    from station.client import pairing

    found = pairing.lan_addresses()
    if not found:
        pytest.skip("This PC has no network address")
    with socket.socket() as probe:
        probe.bind((found[0], 0))
        port = probe.getsockname()[1]
    loop = Loop()
    plc = loop.run(DemoServer(port, tmp_path / "plc", secure=True, host=found[0]).start())
    try:
        assert decide(host, action="approve", url=plc.endpoint).status_code == 200

        def config():
            stream = host.events("/projects/line/api/stream")
            held = stream.read("config")
            stream.close()
            return held

        held = config()
        project = {**held["project"], "opc": {"endpoint": plc.endpoint, "tags": [SETPOINT]}}
        save = {"kind": "save", "revision": held["revision"], "project": project}
        assert host.post("/projects/line/api/command", save).status_code == 200
        connect = {"kind": "opc", "connect": True, "revision": config()["revision"]}
        assert host.post("/projects/line/api/command", connect).status_code == 200

        def waiting():
            return host.get("/api/plc-access/line").json()["waiting"]

        wait_for(lambda: _some(waiting()), 20, 0.5)
        [server] = waiting()
        decide(host, action="trust", fingerprint=server["fingerprint"])
        # The PLC has not met this server yet, so somebody trusts it on that PC too.
        wait_for(lambda: _some(list(plc.rejected.glob("*.der"))), 30, 0.5)
        [client] = plc.rejected.glob("*.der")
        client.rename(plc.trusted / "server.der")

        def online():
            [shown] = host.get("/api/projects").json()
            assert shown["opc"] == "online"

        wait_for(online, 40, 0.5)
    finally:
        loop.run(plc.stop())
        loop.close()

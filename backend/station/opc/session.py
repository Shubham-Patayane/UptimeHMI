"""Opening a session with a PLC: which endpoints are allowed, security, sign-in and certificate trust.

A simulated PLC on this computer is anonymous and unsecured. Every other PLC needs a SignAndEncrypt endpoint
and a certificate an administrator approved.
"""

import asyncio
import hashlib
import re
from collections.abc import Callable
from pathlib import Path

from asyncua import Client, ua
from asyncua.crypto.security_policies import SecurityPolicyBasic256Sha256
from cryptography import x509
from cryptography.hazmat.primitives.serialization import Encoding

from station.opc import identity, plc_certificates
from station.opc.certs import _as_der, _first_certificate, certificates
from station.opc.mapping import DEMO_ENDPOINTS, endpoint_url

RETRY_MS = 10_000
# A PLC may lock a user after a few wrong passwords, so a refused sign-in is not repeated every 10 s.
REFUSED_LOGIN_MS = 10 * 60_000

_LOGIN_PROBLEM = re.compile(r"BadUserAccessDenied|BadIdentityToken")
_TRUST_MESSAGE = "Check certificate trust and security policy"
_TRUST_PROBLEM = re.compile(r"BadCertificate|verification|security|policy|untrusted", re.IGNORECASE)


class LoginNeeded(Exception):
    """The PLC does not offer the way this station would sign in."""


def approved_endpoints(raw: str = "") -> list[str]:
    extra = [endpoint_url(item.strip()) for item in (raw or "").split(",") if item.strip()]
    return list(dict.fromkeys([*DEMO_ENDPOINTS, *extra]))


def new_client(endpoint: str) -> Client:
    client = Client(endpoint, timeout=4)
    client.name = client.description = "UptimeHmi"
    return client


async def open_session(
    client: Client, endpoint: str, root: Path, vouched: Callable[[], frozenset[bytes]]
) -> None:
    """Connect `client`, or raise. `root` holds this station's identity, sign-ins and trusted certificates;
    `vouched` gives the certificates the server trusts for this project."""

    async def validate(presented: x509.Certificate, _: ua.ApplicationDescription) -> None:
        if not await asyncio.to_thread(_trusted, presented, endpoint, root, vouched()):
            raise ua.UaStatusCodeError(ua.StatusCodes.BadCertificateUntrusted)

    if endpoint not in DEMO_ENDPOINTS:
        await asyncio.to_thread(identity.ensure, root)
        client.application_uri = identity.application_uri(root)
        login = identity.logins(root).get(endpoint)
        # Discovery runs over an unsecured channel. Only a SignAndEncrypt endpoint whose
        # certificate is already trusted may proceed to a session.
        endpoints = await asyncio.wait_for(client.connect_and_get_server_endpoints(), 5)
        description = Client.find_endpoint(
            endpoints, ua.MessageSecurityMode.SignAndEncrypt, SecurityPolicyBasic256Sha256.URI
        )
        server = _first_certificate(description.ServerCertificate)
        offered = {token.TokenType for token in description.UserIdentityTokens or []}
        await validate(x509.load_der_x509_certificate(server), description.Server)
        client.certificate_validator = validate
        if login:
            if offered and ua.UserTokenType.UserName not in offered:
                raise LoginNeeded("This PLC does not accept a user name. Remove the sign-in.")
            client.set_user(login["name"])
            client.set_password(login["password"])
        elif offered and ua.UserTokenType.Anonymous not in offered:
            raise LoginNeeded("This PLC asks for a user name and password")
        await client.set_security(
            SecurityPolicyBasic256Sha256,
            identity.certificate_file(root),
            identity.key_file(root),
            server_certificate=server,
            mode=ua.MessageSecurityMode.SignAndEncrypt,
        )
    await asyncio.wait_for(client.connect(), 5)


def _trusted(
    presented: x509.Certificate, endpoint: str, root: Path, vouched: frozenset[bytes]
) -> bool:
    """Trust only server certificates an administrator placed in trusted/certs or approved on
    the PLC connection page.
    Unknown certificates are parked in rejected/ for review."""
    der = presented.public_bytes(Encoding.DER)
    plc_certificates.showed(root, endpoint, der)
    if der in vouched:
        return True
    trusted = root / "trusted" / "certs"
    trusted.mkdir(parents=True, exist_ok=True)
    for file in trusted.iterdir():
        if file.is_file() and _as_der(file.read_bytes()) == der:
            return True
    rejected = root / "rejected"
    rejected.mkdir(parents=True, exist_ok=True)
    (rejected / f"{hashlib.sha256(der).hexdigest()[:20]}.der").write_bytes(der)
    return False


async def try_plc(endpoint: str, root: Path) -> tuple[bool, str]:
    """Connect once, sign in and leave again. Returns whether it worked and what to tell the engineer."""
    client = new_client(endpoint)
    try:
        await open_session(client, endpoint, root, frozenset)
        return True, "The PLC answers and lets this project in."
    except Exception as error:
        message, _ = connection_problem(error, endpoint, root)
        held = plc_certificates.certificate_of(
            root, endpoint, set(certificates(root / "trusted/certs"))
        )
        if message == _TRUST_MESSAGE and held:
            message = (
                "The PLC does not accept this server's certificate yet. Load it into the PLC."
                if held["trusted"]
                else "The PLC answers. Check its certificate and trust it, then try again."
            )
        return False, message
    finally:
        try:
            await asyncio.wait_for(client.disconnect(), 5)
        except Exception:
            client.disconnect_socket()


def connection_problem(error: BaseException, endpoint: str, root: Path) -> tuple[str, int]:
    """What to tell the operator about a failed connection, and how long to wait before the next try (ms)."""
    # asyncua names the status code in the class, not always in the text.
    text = f"{type(error).__name__} {error}"
    if isinstance(error, LoginNeeded):
        return str(error), RETRY_MS
    if _LOGIN_PROBLEM.search(text):
        if endpoint in identity.logins(root):
            return "The PLC refused the user name or password", REFUSED_LOGIN_MS
        return "This PLC asks for a user name and password", RETRY_MS
    if _TRUST_PROBLEM.search(text):
        return _TRUST_MESSAGE, RETRY_MS
    return "Cannot read endpoint. Check the server and address.", RETRY_MS

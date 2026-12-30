"""Which PLCs a project may reach, how it signs in, and the certificates on both sides.

An administrator decides all of it on the PLC connection page. Addresses approved there are kept in
`.plc-addresses.json` next to the projects and come on top of those from the environment. Trusted
certificates are the files in the project's `opc-client/trusted/certs`; the project's own
certificate and its PLC sign-ins are in `opc-client` too (`station.opc.identity`).
"""

import asyncio
import base64
import binascii
import hashlib
import logging
from pathlib import Path
from typing import Any

import httpx
from cryptography import x509
from cryptography.hazmat.primitives.serialization import Encoding
from cryptography.x509.oid import NameOID
from fastapi import FastAPI, Request
from fastapi.responses import Response

from station.core import wire
from station.core.wire import InputError
from station.opc import identity, plc_certificates
from station.opc.certs import _first_certificate, certificates, fingerprint
from station.opc.mapping import DEMO_ENDPOINTS, endpoint_url, source_endpoints
from station.opc.session import try_plc
from station.server.access import is_admin, project_engineer
from station.server.replies import Json, Reply, json_body
from station.server.sessions import Sessions
from station.storage.audit import append_entries

log = logging.getLogger("uptime_hmi")
ADDRESS_LIMIT = 32
_FILE_LIMIT = 64 * 1024


def trusted_certificates(folder: Path) -> list[str]:
    """The trusted PLC certificates of a project, for a client PC that connects in its name."""
    held = certificates(folder / "trusted" / "certs")
    return [base64.b64encode(der).decode() for _, der in held.values()]


def _describe(fingerprint: str, der: bytes) -> dict[str, Any]:
    certificate = x509.load_der_x509_certificate(_first_certificate(der))
    names = certificate.subject.get_attributes_for_oid(NameOID.COMMON_NAME)
    return {
        "fingerprint": fingerprint,
        "name": str(names[0].value) if names else "Unnamed certificate",
        "until": int(certificate.not_valid_after_utc.timestamp() * 1000),
    }


def _own(certificate: x509.Certificate) -> dict[str, Any]:
    der = certificate.public_bytes(Encoding.DER)
    return _describe(fingerprint(der), der)


def _upload(body: Any, key: str) -> bytes:
    """A file the page read, as base64."""
    text = wire.field(body, key)
    if not isinstance(text, str) or not text or len(text) > _FILE_LIMIT:
        raise InputError("Choose a certificate file")
    try:
        return base64.b64decode(text, validate=True)
    except binascii.Error, ValueError:
        raise InputError("Cannot read this file") from None


def _certificate_of(folder: Path, url: str, trusted: set[str]) -> dict[str, Any] | None:
    held = plc_certificates.certificate_of(folder, url, trusted)
    if held is None:
        return None
    der = held.pop("der")
    return {**_describe(fingerprint(der), der), **held}


def access(manager: Any, project: str) -> dict[str, Any]:
    folder = manager.directory / project / "opc-client"
    trusted = certificates(folder / "trusted" / "certs")
    waiting = {
        key: held for key, held in certificates(folder / "rejected").items() if key not in trusted
    }
    own = identity.load(folder)
    signed = identity.logins(folder)
    added = manager.addresses.get(project, [])
    return {
        "addresses": [
            {
                "url": url,
                "removable": url in added,
                "secure": url not in DEMO_ENDPOINTS,
                "login": signed[url]["name"] if url in signed else None,
                "certificate": _certificate_of(folder, url, set(trusted)),
            }
            for url in manager.approved(project)
        ],
        "waiting": [_describe(key, der) for key, (_, der) in waiting.items()],
        "trusted": [_describe(key, der) for key, (_, der) in trusted.items()],
        "own": _own(own) if own else None,
    }


def _held(folder: Path) -> x509.Certificate:
    held = identity.load(folder)
    if held is None:
        raise InputError("Cannot read the new certificate")
    return held


def _change(manager: Any, project: str, body: Any, document: dict[str, Any] | None) -> str:
    """Carry out one decision and return the line for the activity log."""
    action = wire.field(body, "action")
    if action in ("approve", "withdraw"):
        url = endpoint_url(wire.field(body, "url"))
        added = list(manager.addresses.get(project, []))
        if action == "approve":
            if url in manager.approved(project):
                raise InputError("This address is already approved")
            if len(added) >= ADDRESS_LIMIT:
                raise InputError(f"Approve up to {ADDRESS_LIMIT} addresses")
            manager.set_addresses(project, [*added, url])
            return f"Approved PLC address · {url}"
        if url not in added:
            raise InputError("This address cannot be removed here")
        opc = (document or {}).get("opc") or {}
        if url in (source_endpoints(opc) if opc else ()):
            raise InputError("The project uses this address. Choose another one first.")
        manager.set_addresses(project, [item for item in added if item != url])
        folder = manager.directory / project / "opc-client"
        identity.save_logins(folder, {url: None})
        plc_certificates.forget(folder, url)
        return f"Removed PLC address · {url}"
    folder = manager.directory / project / "opc-client"
    if action in ("login", "logout"):
        url = endpoint_url(wire.field(body, "url"))
        if url in DEMO_ENDPOINTS or url not in manager.approved(project):
            raise InputError("Choose an allowed address of a real PLC")
        if action == "logout":
            identity.save_logins(folder, {url: None})
            return f"Removed PLC sign-in · {url}"
        login = identity.parse_login(wire.field(body, "name"), wire.field(body, "password"))
        identity.save_logins(folder, {url: login})
        return f"Set PLC sign-in · {url} as {login['name']}"
    if action == "create-certificate":
        identity.create(folder)
        return f"Created own PLC certificate · {_own(_held(folder))['fingerprint']}"
    if action == "install-certificate":
        password = wire.field(body, "password") or ""
        if not isinstance(password, str):
            raise InputError("Invalid password")
        identity.install(folder, _upload(body, "certificate"), _upload(body, "key"), password)
        return f"Installed own PLC certificate · {_own(_held(folder))['fingerprint']}"
    if action == "add-trusted":
        der = identity.read_certificate(_upload(body, "certificate"))
        # With an address, the file is the certificate of that PLC.
        url = wire.field(body, "url")
        if url is not None:
            if url in DEMO_ENDPOINTS or url not in manager.approved(project):
                raise InputError("Choose an allowed address of a real PLC")
            plc_certificates.imported(folder, url, der)
        target = folder / "trusted" / "certs"
        target.mkdir(parents=True, exist_ok=True)
        (target / f"{hashlib.sha256(der).hexdigest()[:20]}.der").write_bytes(der)
        return f"Trusted PLC certificate · {f'{url} ' if url else ''}{fingerprint(der)}"
    if action in ("trust", "distrust"):
        source = folder / ("rejected" if action == "trust" else "trusted/certs")
        target = folder / ("trusted/certs" if action == "trust" else "rejected")
        key = wire.field(body, "fingerprint")
        held = certificates(source).get(key) if isinstance(key, str) else None
        if held is None:
            raise InputError("This certificate is no longer in the list")
        file, der = held
        target.mkdir(parents=True, exist_ok=True)
        (target / f"{hashlib.sha256(der).hexdigest()[:20]}.der").write_bytes(der)
        file.unlink()
        if action == "trust":
            for url in manager.approved(project):
                plc_certificates.accept(folder, url, key)
        done = "Trusted" if action == "trust" else "Stopped trusting"
        return f"{done} PLC certificate · {key}"
    raise InputError("Unknown action")


def install_plc_access(app: FastAPI, manager: Any, sessions: Sessions) -> None:
    def allowed(request: Request, project: str, change: bool) -> dict[str, Any]:
        user = project_engineer(request, sessions, manager, project)
        if change and not is_admin(user):
            raise Reply(403, "Admin access required")
        return user

    @app.get("/api/plc-access/{project}")
    async def show(project: str, request: Request) -> Response:
        allowed(request, project, False)
        return Json(await asyncio.to_thread(access, manager, project))

    @app.get("/api/plc-access/{project}/certificate")
    async def certificate(project: str, request: Request) -> Response:
        """This project's own public certificate, which the PLC must accept."""
        allowed(request, project, False)
        file = manager.directory / project / "opc-client/own/certs/client_certificate.der"
        if not file.is_file():
            raise Reply(404, "This project has no certificate yet. Create one first.")
        return Response(
            file.read_bytes(),
            media_type="application/pkix-cert",
            headers={"Content-Disposition": f'attachment; filename="uptimehmi-{project}.der"'},
        )

    @app.post("/api/plc-access/{project}/test")
    async def test(project: str, request: Request) -> Response:
        """Try one allowed PLC now, apart from the project's own connection."""
        allowed(request, project, False)
        url = wire.field(await json_body(request), "url")
        if url not in manager.approved(project):
            raise Reply(400, "This address is not allowed yet")
        folder = manager.directory / project / "opc-client"
        ok, message = await try_plc(url, folder)
        found = await asyncio.to_thread(access, manager, project)
        return Json({"ok": ok, "message": message, "access": found})

    @app.post("/api/plc-access/{project}")
    async def change(project: str, request: Request) -> Response:
        user = allowed(request, project, True)
        body = await json_body(request)
        entry = manager.entries[project]
        await manager.refresh([entry])
        document = entry.live["project"] if entry.worker and entry.live else entry.saved
        try:
            done = await asyncio.to_thread(_change, manager, project, body, document)
        except InputError as error:
            raise Reply(400, str(error)) from None
        except OSError as error:
            raise Reply(507, f"Cannot store this: {error}") from None
        await manager.tell_addresses(entry)
        action = wire.field(body, "action")
        if action not in ("approve", "withdraw"):
            await tell_worker(entry, "retry", {"reopen": action not in ("trust", "add-trusted")})
        what, _, detail = done.partition(" · ")
        await asyncio.to_thread(
            append_entries,
            str(manager._database(project)),
            [{"actor": user["name"], "action": what, "detail": detail}],
        )
        return Json(await asyncio.to_thread(access, manager, project))


def client_logins(folder: Path, source: dict[str, Any]) -> dict[str, dict[str, str] | None]:
    """The sign-in of each PLC of a project, for the client PC that runs its sequences."""
    held = identity.logins(folder)
    return {url: held.get(url) for url in source_endpoints(source)}


async def tell_worker(entry: Any, what: str, body: Any) -> None:
    """A running station learns a decision at once; a stopped one reads it at its start."""
    if entry.worker is None:
        return
    try:
        response = await entry.worker.http.post(
            f"/internal/{what}", headers=entry.worker.headers(), json=body, timeout=5
        )
        response.raise_for_status()
    except httpx.HTTPError:
        log.exception("Could not pass the PLC settings to %s", entry.id)

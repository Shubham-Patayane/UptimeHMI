"""An OPC UA server with one simulated plant under Objects → UptimeHmi.

It listens on this PC only, or encrypted on one of its network addresses for other PCs.

The plant is a scan-cycle model stepped by elapsed time. Writable nodes are the operator inputs: a
write outside a node's range is refused with BadOutOfRange, a write to any other node with
BadNotWritable.
"""

import asyncio
import hashlib
import socket
import time
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from asyncua import Server, ua
from asyncua.crypto.cert_gen import setup_self_signed_certificate
from cryptography import x509
from cryptography.hazmat.primitives.serialization import Encoding
from cryptography.x509.oid import ExtendedKeyUsageOID

from simulators.catalog import speaking
from simulators.opcua.plant import TICK, Plant
from simulators.opcua.ranges import refuse_out_of_range
from simulators.opcua.sign_in import OneUser
from simulators.opcua.values import show, shut_down

SERVER_URI = "urn:uptimehmi:demo"


class DemoServer:
    def __init__(
        self,
        port: int,
        root: Path,
        secure: bool = False,
        plant: str = "heating",
        seed: int | None = None,
        speed: float = 1.0,
        host: str = "127.0.0.1",
        login: tuple[str, str] | None = None,
    ) -> None:
        """`speed` scales simulated time against real time. `host` is the address to listen on; `login`
        is the only user name and password that may connect."""
        self.host = host
        self.login = login
        self.port = port
        self.root = root
        self.secure = secure
        self.plant: Plant = speaking("opcua")[plant].load()(seed)
        self.speed = speed
        self.server = Server(user_manager=OneUser(*login) if login else None)
        self._ids = {name: ua.NodeId(name, 1) for name in self.plant.NODES}
        self._shown: dict[str, Any] = {}
        self._task: asyncio.Task[None] | None = None

    @property
    def endpoint(self) -> str:
        return f"opc.tcp://{self.host}:{self.port}/uptimehmi"

    @property
    def server_der(self) -> Path:
        return self.root / "server" / "own" / "certs" / "server_certificate.der"

    @property
    def trusted(self) -> Path:
        """Client certificates (DER or PEM) the secure demo accepts."""
        return self.root / "server" / "trusted" / "certs"

    @property
    def rejected(self) -> Path:
        """Certificates of clients that tried and are not trusted; the start window lists them."""
        return self.root / "server" / "rejected"

    async def _validate_client(
        self, presented: x509.Certificate, _: ua.ApplicationDescription
    ) -> None:
        der = presented.public_bytes(Encoding.DER)
        if not any(file.read_bytes() == der for file in self.trusted.glob("*.der")):
            self.rejected.mkdir(parents=True, exist_ok=True)
            (self.rejected / f"{hashlib.sha256(der).hexdigest()[:20]}.der").write_bytes(der)
            raise ua.UaStatusCodeError(ua.StatusCodes.BadCertificateUntrusted)

    async def start(self) -> DemoServer:
        server = self.server
        await server.init()
        server.set_endpoint(self.endpoint)
        server.set_server_name("UptimeHMI demo")
        await server.set_application_uri(SERVER_URI)
        server.set_identity_tokens(
            [ua.UserNameIdentityToken if self.login else ua.AnonymousIdentityToken]
        )
        if self.secure:
            key = self.root / "server" / "own" / "private" / "private_key.pem"
            key.parent.mkdir(parents=True, exist_ok=True)
            self.server_der.parent.mkdir(parents=True, exist_ok=True)
            self.trusted.mkdir(parents=True, exist_ok=True)
            await setup_self_signed_certificate(
                key,
                self.server_der,
                SERVER_URI,
                socket.gethostname(),
                [ExtendedKeyUsageOID.SERVER_AUTH],
                {},
            )
            await server.load_certificate(self.server_der)
            await server.load_private_key(key)
            server.set_security_policy([ua.SecurityPolicyType.Basic256Sha256_SignAndEncrypt])
            server.set_certificate_validator(self._validate_client)
        else:
            server.set_security_policy([ua.SecurityPolicyType.NoSecurity])
        folder = await server.nodes.objects.add_folder_with_id(
            ua.NodeId("UptimeHmi", 1), ua.QualifiedName("UptimeHmi")
        )
        for name, (kind, _, _) in self.plant.NODES.items():
            variable = await folder.add_variable_with_id(
                self._ids[name], ua.QualifiedName(name), ua.Variant(self.plant.values[name], kind)
            )
            if name in self.plant.WRITABLE:
                await variable.set_writable()
        self._shown = dict(self.plant.values)
        refuse_out_of_range(server, self.plant)
        await server.start()
        stamp = datetime.now(UTC)
        for name, (kind, _, _) in self.plant.NODES.items():
            await show(self.server, self._ids[name], self.plant.values[name], kind, stamp)
        self._task = asyncio.create_task(self._run())
        return self

    async def _run(self) -> None:
        last = time.monotonic()
        while True:
            await asyncio.sleep(TICK)
            now = time.monotonic()
            stamp = datetime.now(UTC)
            for name in self.plant.WRITABLE:
                held = self.server.read_attribute_value(self._ids[name])
                written = held.Value.Value  # type: ignore[union-attr]
                if written != self._shown[name]:
                    self.plant.values[name] = self._shown[name] = written
                    variant = ua.Variant(written, self.plant.NODES[name][0])
                    await self.server.write_attribute_value(
                        self._ids[name],
                        ua.DataValue(Value=variant, SourceTimestamp=stamp, ServerTimestamp=stamp),
                    )
                elif held.SourceTimestamp is None:
                    variant = ua.Variant(written, self.plant.NODES[name][0])
                    await self.server.write_attribute_value(
                        self._ids[name],
                        ua.DataValue(Value=variant, SourceTimestamp=stamp, ServerTimestamp=stamp),
                    )
            # A stalled loop (e.g. a suspended laptop) resumes without a physics jump.
            self.plant.step(min(now - last, 0.5) * self.speed)
            last = now
            stamp = datetime.now(UTC)
            for name, value in self.plant.values.items():
                if value != self._shown[name]:
                    self._shown[name] = value
                    kind = self.plant.NODES[name][0]
                    await show(self.server, self._ids[name], value, kind, stamp)

    async def stop(self) -> None:
        await shut_down(self.server, self._task)

    @property
    def sessions(self) -> int:
        return len(self.server.iserver._external_sessions)

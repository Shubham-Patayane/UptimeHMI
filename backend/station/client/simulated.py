"""The simulated PLCs of the start window: who may connect, and how each one is started.

By itself a simulated PLC answers this PC only. Opened to other PCs, the OPC UA ones behave like a
real PLC: encrypted, with a certificate on each side to trust and, if wanted, a user name.
"""

import secrets
import time
from pathlib import Path
from typing import Any

from simulators.catalog import PLCS
from station.client import pairing
from station.opc.certs import certificates
from station.storage.files import load_json, save_json

LOOPBACK = "127.0.0.1"
LOGIN_NAME = "hmi"
_ADDRESS_SECONDS = 15


class SimulatedPlcs:
    def __init__(self, base: Path) -> None:
        self._base = base
        self._file = base / "simulated-plcs.json"
        self._settings = load_json(self._file)
        self._plcs = {f"plc-{plc.name}": plc for plc in PLCS}
        self._addresses: list[str] = []
        self._looked = float("-inf")

    @property
    def names(self) -> tuple[str, ...]:
        return tuple(self._plcs)

    def _lan(self) -> list[str]:
        if time.monotonic() - self._looked > _ADDRESS_SECONDS:
            self._addresses, self._looked = pairing.lan_addresses(), time.monotonic()
        return self._addresses

    def _host(self, name: str) -> str:
        host = (self._settings.get(name) or {}).get("host", LOOPBACK)
        if host == LOOPBACK or host in self._lan():
            return host
        # The router gave this PC another address since.
        return self._lan()[0] if self._lan() else LOOPBACK

    def _secured(self, name: str) -> bool:
        """Open to other PCs, OPC UA asks for certificates. Modbus TCP has nothing to ask for."""
        return self._plcs[name].protocol == "opcua" and self._host(name) != LOOPBACK

    def _login(self, name: str) -> str:
        """The password when a user name is asked for, else ""."""
        if not self._secured(name):
            return ""
        return str((self._settings.get(name) or {}).get("password") or "")

    def _folder(self, name: str) -> Path:
        return self._base / "data" / f"opc-demo-{self._plcs[name].name}" / "server"

    def configure(self, name: str, host: str, login: bool) -> None:
        if name not in self.names or (host != LOOPBACK and host not in self._lan()):
            return
        held = self._settings.get(name) or {}
        password = (held.get("password") or secrets.token_hex(4)) if login else ""
        self._settings = {**self._settings, name: {"host": host, "password": password}}
        save_json(self._file, self._settings)

    def arguments(self, name: str) -> tuple[str, ...]:
        plc, host = self._plcs[name], self._host(name)
        if plc.protocol == "modbus":
            return ("--modbus-demo", "--device", plc.name, "--host", host)
        start = ("--opc-demo", plc.name)
        if not self._secured(name):
            return start
        password = self._login(name)
        login = ("--login", f"{LOGIN_NAME}:{password}") if password else ()
        return (*start, "--secure", "--host", host, *login)

    def describe(self) -> dict[str, Any]:
        return {name: self._describe(name) for name in self.names}

    def _describe(self, name: str) -> dict[str, Any]:
        plc, host, secured = self._plcs[name], self._host(name), self._secured(name)
        shown: dict[str, Any] = {
            "title": plc.title,
            "address": plc.address(host),
            "host": host,
            "addresses": self._lan(),
            "secured": secured,
            "login": None,
        }
        if not secured:
            return {**shown, "own": None, "waiting": []}
        folder = self._folder(name)
        if password := self._login(name):
            shown["login"] = {"name": LOGIN_NAME, "password": password}
        trusted = certificates(folder / "trusted" / "certs")
        waiting = [key for key in certificates(folder / "rejected") if key not in trusted]
        return {
            **shown,
            "own": next(iter(certificates(folder / "own" / "certs")), None),
            "waiting": waiting,
        }

    def trust(self, name: str, key: str) -> None:
        if name not in self._plcs:
            return
        folder = self._folder(name)
        held = certificates(folder / "rejected").get(key)
        if held is None:
            return
        file, der = held
        target = folder / "trusted" / "certs"
        target.mkdir(parents=True, exist_ok=True)
        (target / file.name).write_bytes(der)
        file.unlink(missing_ok=True)

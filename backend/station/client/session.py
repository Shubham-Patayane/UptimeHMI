"""This PC as a client of one server: finds it, trusts it once, logs data and runs its projects.

It has no window of its own. The start window shows `describe()` and calls the actions here.
"""

import contextlib
import socket
import sqlite3
import ssl
import subprocess
import threading
import webbrowser
from collections.abc import Callable
from pathlib import Path
from typing import Any
from urllib.parse import quote

from station.client import pairing
from station.client.desktop import end
from station.client.logger import LoggerService
from station.client.panel_window import open_panel
from station.client.server_off import keep_authority, kept_authority
from station.sequences.host import SequenceHost
from station.storage.files import load_json, save_json

DEFAULT_PORT = 4188
RETRY_SECONDS = 10
# Where the server's screens open: the usual browser, a window of this app, or the whole display.
VIEWS = ("browser", "window", "full")


class NotTrusted(Exception):
    """The server shows another certificate than the one this PC trusts."""


def parse_address(text: str) -> tuple[str, int]:
    host, _, port = text.strip().partition(":")
    socket.inet_aton(host)
    value = int(port or DEFAULT_PORT)
    if not 1 <= value <= 65535:
        raise ValueError
    return host, value


def start_logger(base: Path, origin: str, authority: bytes) -> LoggerService | None:
    verify = ssl.create_default_context(cadata=authority)
    try:
        logger = LoggerService(base / "client", origin, verify)
        logger.start()
    except OSError, sqlite3.Error:
        return None
    try:
        sequences = SequenceHost(base / "client", origin, logger.client, verify, stations=True)
        sequences.start()
        logger.sequences = sequences
    except OSError, sqlite3.Error:
        pass
    return logger


def stop_logger(logger: LoggerService) -> None:
    if logger.sequences:
        logger.sequences.stop()
    logger.stop()


def screens_address(
    origin: str, machine: str, logger: LoggerService | None, server_off: bool
) -> str:
    """The server's screens, or this PC's own while the server is off."""
    sequences = logger.sequences if logger else None
    own = sequences.own_screens(machine) if sequences and server_off else None
    address = own or f"{origin}/projects{f'/{quote(machine)}/#screens' if machine else ''}"
    if logger:
        # The fragment never reaches the server; the page keeps the loopback address and token.
        address += f"{'&' if '#' in address else '#'}logger={logger.port}.{logger.token}"
    return address


class ClientSession:
    def __init__(self, base: Path) -> None:
        self._base = base
        self._file = base / "client" / "client.json"
        self._settings = load_json(self._file)
        # One connection attempt at a time; the page asks for the state meanwhile.
        self._busy = threading.Lock()
        self._state = "off"
        self._problem = ""
        self._logger: LoggerService | None = None
        self._windows: list[subprocess.Popen[bytes]] = []
        # A server seen for the first time: its address, certificate and fingerprint.
        self._first: tuple[str, int, bytes, str] | None = None
        self._servers: list[dict[str, Any]] = []
        self._searching = False
        self._retry: threading.Event | None = None

    # --- what the page shows -----------------------------------------------------------------

    @property
    def view(self) -> str:
        held = self._settings.get("view")
        if held in VIEWS:
            return str(held)
        return "full" if self._settings.get("kiosk") else "browser"

    @property
    def connected(self) -> bool:
        return self._state == "connected"

    @property
    def _origin(self) -> str:
        return f"https://{self._settings.get('server', '')}"

    def _activity(self) -> list[str]:
        """What this PC does for the server: logging, and the projects it runs."""
        if not (logger := self._logger):
            return []
        lines = list(logger.summary())
        if sequences := logger.sequences:
            with contextlib.suppress(Exception):
                lines += sequences.call(sequences.overview(), 2)
        return lines

    def describe(self) -> dict[str, Any]:
        lines = self._activity() if self.connected else []
        logger = self._logger
        sequences = logger.sequences if logger else None
        return {
            "state": self._state,
            "problem": self._problem,
            "server": self._settings.get("server", ""),
            "machine": self._settings.get("machine", ""),
            "view": self.view,
            "servers": self._servers,
            "searching": self._searching,
            "fingerprint": self._first[3] if self._first else None,
            "retrying": self._retry is not None,
            "activity": lines,
            "logger": logger is not None,
            "sequences": sequences is not None,
            "serverOff": bool(sequences and sequences.server_off),
        }

    # --- finding and trusting a server -------------------------------------------------------

    def search(self, address: str = "") -> None:
        if self._searching:
            return
        try:
            port = parse_address(address)[1]
        except OSError, ValueError:
            port = DEFAULT_PORT
        self._searching = True
        try:
            found = pairing.discover() or pairing.sweep(pairing.lan_addresses(), port)
            self._servers = [
                {"name": item["name"], "address": f"{item['host']}:{item['port']}"}
                for item in found
            ]
        finally:
            self._searching = False

    def connect(self, address: str, machine: str = "", view: str = "browser") -> None:
        """Connect to a server. One seen for the first time waits for `confirm`."""
        self.stop_retrying()
        try:
            host, port = parse_address(address)
        except OSError, ValueError:
            self._problem = "Enter an IPv4 address, for example 192.168.1.20:4188"
            return
        with self._busy:
            if self._state == "connected":
                return
            self._settings.update(
                machine=machine.strip(), view=view if view in VIEWS else "browser"
            )
            self._attempt(host, port)

    def confirm(self, matches: bool) -> None:
        """The person at this PC compared the fingerprint of a new server."""
        with self._busy:
            first, self._first = self._first, None
            if not first:
                return
            self._state = "off"
            if not matches:
                return
            host, port, authority, seen = first
            try:
                pairing.trust_on_windows(authority, self._base / "client")
            except OSError as error:
                self._problem = str(error)
                return
            self._settings.setdefault("pinned", {})[f"{host}:{port}"] = seen
            self._attempt(host, port)

    def _attempt(self, host: str, port: int) -> None:
        self._state, self._problem, self._first = "connecting", "", None
        origin, key = f"https://{host}:{port}", f"{host}:{port}"
        state = "off"
        try:
            authority = pairing.fetch_authority(host, port)
            seen = pairing.fingerprint(authority)
            pinned = self._settings.setdefault("pinned", {}).get(key)
            if pinned and pinned != seen:
                raise NotTrusted(
                    f"The server at {key} has a different identity than before. Do not continue"
                    " unless your administrator replaced the server."
                    f" Expected {pinned}, received {seen}."
                )
            if not pinned:
                self._first, state = (host, port, authority, seen), "confirm"
                return
            pairing.verify_trusted(host, port, authority)
            keep_authority(self._base, host, port, authority)
            self._logger = start_logger(self._base, origin, authority)
        except NotTrusted as error:
            self._problem = str(error)
            return
        except (OSError, ValueError) as error:
            self._logger = self._carry_on(origin, host, port, error)
            if self._logger is None:
                hint = " Is the server running? A firewall or the Wi-Fi may block the connection."
                self._problem = (
                    f"Cannot connect: {error}{hint if isinstance(error, OSError) else ''}"
                )
                return
        finally:
            self._state = state
        self._state = "connected"
        self._settings["server"] = key
        save_json(self._file, self._settings)
        self.open()

    def _carry_on(
        self, origin: str, host: str, port: int, error: Exception
    ) -> LoggerService | None:
        """The server is off: go on with the projects this PC runs, if there are any."""
        authority = kept_authority(self._base, self._settings, host, port, error)
        logger = start_logger(self._base, origin, authority) if authority else None
        if logger and not (logger.sequences and logger.sequences.hosted):
            stop_logger(logger)
            return None
        return logger

    def connect_by_itself(self, then: Callable[[], Any]) -> None:
        """For a PC that starts as a client: use the last server, and try until it answers.
        `then` runs once connected. A PC that never had a server waits for the connect form."""
        server = str(self._settings.get("server", ""))
        if server not in self._settings.get("pinned", {}):
            return
        ended = self._retry = threading.Event()

        def attempts() -> None:
            host, port = parse_address(server)
            while not ended.is_set():
                with self._busy:
                    if ended.is_set() or self._state != "off":
                        break
                    self._attempt(host, port)
                if self.connected:
                    then()
                if self._state != "off":
                    break
                ended.wait(RETRY_SECONDS)
            if self._retry is ended:
                self._retry = None

        threading.Thread(target=attempts, daemon=True).start()

    def stop_retrying(self) -> None:
        if ended := self._retry:
            ended.set()
            self._retry = None

    # --- while connected ---------------------------------------------------------------------

    def open(self) -> None:
        """Show the screens where the person at this PC wants them."""
        if self._state != "connected":
            return
        origin, machine = self._origin, str(self._settings.get("machine", ""))
        logger = self._logger
        server_off = bool(logger and logger.sequences and logger.sequences.server_off)
        address = screens_address(origin, machine, logger, server_off)
        if self.view == "browser":
            webbrowser.open(address)
            return
        self._windows = [window for window in self._windows if window.poll() is None]
        profile = self._base / "client" / "window"
        self._windows.append(open_panel(address, profile, self.view == "full"))

    def set_view(self, view: str) -> None:
        if view in VIEWS:
            self._settings["view"] = view
            save_json(self._file, self._settings)

    def stop_sequences(self) -> int:
        """Being at this PC is the authorisation: stopping must work with no server and no sign-in."""
        sequences = self._logger.sequences if self._logger else None
        if sequences is None:
            return 0
        return sequences.call(sequences.stop_all(f"Local stop on {socket.gethostname()}"))

    def certificate(self) -> Path:
        """What a PLC must accept when this PC talks to it directly."""
        from station.opc import identity

        folder = self._base / "client" / "opc-client"
        identity.ensure(folder)
        return identity.certificate_file(folder)

    def disconnect(self) -> None:
        """Stops logging and running projects on this PC, and closes the windows it opened."""
        self.stop_retrying()
        with self._busy:
            logger, self._logger = self._logger, None
            windows, self._windows = self._windows, []
            self._state, self._problem, self._first = "off", "", None
            if logger:
                stop_logger(logger)
            for window in windows:
                end(window)

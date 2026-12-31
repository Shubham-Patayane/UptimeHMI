"""Start window of the app: everything this PC can run, in one window.

The server and the simulated PLCs run as other copies of this program (the same way the server starts
project workers), so one part failing never takes the others down. The client part runs in this process,
because it shows what it is doing here. Closing the window stops everything it started.
"""

import logging
import os
import subprocess
import sys
import threading
import time
import webbrowser
from pathlib import Path
from typing import Any

from cryptography import x509
from cryptography.hazmat.primitives.serialization import Encoding

from station.client import one_window, pairing
from station.client.desktop import ICON, NO_WINDOW, command, end
from station.client.server_setup import create_server, server_file, setup_addresses
from station.client.session import ClientSession
from station.client.simulated import SimulatedPlcs
from station.client.start_page import page
from station.storage.files import load_json
from station.support.report import ISSUE_URL, file_name, problem_report

_SERVER_START_SECONDS = 60


class StartPanel:
    """The page calls these methods through pywebview's js_api; names starting with _ are not exposed."""

    def __init__(self, base: Path) -> None:
        self._base = base
        self._logs = base / "logs"
        self._plcs = SimulatedPlcs(base)
        self._client = ClientSession(base)
        self._running: dict[str, subprocess.Popen[bytes]] = {}
        self._notice = ""
        self._window: Any = None
        self._leaving = False

    def status(self) -> dict[str, Any]:
        parts = {}
        for name in ("server", *self._plcs.names):
            process = self._running.get(name)
            code = None if process is None else process.poll()
            parts[name] = {"running": process is not None and code is None, "exit": code}
        return {
            "parts": parts,
            "server": self._server_url(),
            "addresses": setup_addresses() if not self._server_url() else [],
            "fingerprint": self._fingerprint(),
            "plcs": self._plcs.describe(),
            "client": self._client.describe(),
            "notice": self._notice,
        }

    def start(self, name: str) -> dict[str, Any]:
        parts = self.status()["parts"]
        ready = name != "server" or self._server_url()
        if ready and name in parts and not parts[name]["running"]:
            self._notice = ""
            arguments = ("--server",) if name == "server" else self._plcs.arguments(name)
            self._logs.mkdir(parents=True, exist_ok=True)
            with (self._logs / f"{name}.log").open("ab") as log:
                self._running[name] = subprocess.Popen(
                    command(*arguments),
                    cwd=self._base,
                    stdin=subprocess.DEVNULL,
                    stdout=log,
                    stderr=subprocess.STDOUT,
                    creationflags=NO_WINDOW,
                )
            if name == "server":
                process = self._running[name]
                threading.Thread(target=self._show_server, args=(process,), daemon=True).start()
        return self.status()

    def stop(self, name: str) -> dict[str, Any]:
        if process := self._running.pop(name, None):
            end(process)
        return self.status()

    # --- the server --------------------------------------------------------------------------

    def setup_server(self, values: dict[str, Any]) -> str | None:
        """Create and start a new server; the text says what is wrong with the form."""
        if problem := create_server(self._base, values):
            return problem
        self.start("server")
        return None

    def open_server(self) -> None:
        """Open the server's pages in the browser of this PC."""
        self._notice = ""
        if not (url := self._server_url()):
            return
        authority = x509.load_pem_x509_certificate(self._authority_file.read_bytes())
        try:
            # The browser trusts what Windows trusts; on the server PC that is added here once.
            pairing.trust_on_windows(authority.public_bytes(Encoding.DER), self._base / "server")
        except OSError as error:
            self._notice = str(error)
            return
        webbrowser.open(url)

    def _show_server(self, process: subprocess.Popen[bytes]) -> None:
        """Open the pages as soon as a server that was just started answers."""
        url = self._server_url()
        if not url:
            return
        host, port = url.removeprefix("https://").rstrip("/").split(":")
        deadline = time.monotonic() + _SERVER_START_SECONDS
        while process.poll() is None and time.monotonic() < deadline:
            try:
                pairing.fetch_authority(host, int(port), timeout=2)
            except OSError, ValueError:
                time.sleep(0.5)
                continue
            self.open_server()
            return

    @property
    def _authority_file(self) -> Path:
        return self._base / "server" / "tls" / "authority.pem"

    def _fingerprint(self) -> str | None:
        """What each client shows at its first connection, to be compared with this."""
        try:
            authority = x509.load_pem_x509_certificate(self._authority_file.read_bytes())
        except OSError, ValueError:
            return None
        return pairing.fingerprint(authority.public_bytes(Encoding.DER))

    def _server_url(self) -> str | None:
        config = load_json(server_file(self._base))
        return (
            f"https://{config['host']}:{config['port']}/"
            if config.get("host") and config.get("port")
            else None
        )

    # --- the client --------------------------------------------------------------------------

    def search(self, address: str) -> dict[str, Any]:
        self._client.search(address)
        return self.status()

    def connect(self, address: str, machine: str, view: str) -> dict[str, Any]:
        self._client.connect(address, machine, view)
        return self.status()

    def confirm(self, matches: bool) -> dict[str, Any]:
        self._client.confirm(matches)
        return self.status()

    def disconnect(self) -> dict[str, Any]:
        self._client.disconnect()
        return self.status()

    def open_screens(self) -> None:
        self._client.open()

    def set_view(self, view: str) -> dict[str, Any]:
        self._client.set_view(view)
        return self.status()

    def stop_sequences(self) -> int:
        return self._client.stop_sequences()

    def save_certificate(self) -> str | None:
        """Returns where the file was saved, or None when nothing was."""
        self._notice = ""
        try:
            content = self._client.certificate().read_bytes()
            return self._save(content, f"uptimehmi-{os.environ.get('COMPUTERNAME', 'pc')}.der")
        except OSError as error:
            self._notice = f"Cannot save the certificate: {error}"
            return None

    def _save(self, content: bytes, name: str) -> str | None:
        """Ask where to save a file, and save it there."""
        import webview

        chosen = self._window.create_file_dialog(webview.FileDialog.SAVE, save_filename=name)
        if not chosen:
            return None
        target = Path(chosen if isinstance(chosen, str) else chosen[0])
        target.write_bytes(content)
        return str(target)

    # --- simulated PLCs ----------------------------------------------------------------------

    def configure(self, name: str, host: str, login: bool) -> dict[str, Any]:
        """Who may connect to a simulated PLC. Applies to its next start."""
        if not self.status()["parts"][name]["running"]:
            self._plcs.configure(name, host, login)
        return self.status()

    def trust(self, name: str, fingerprint: str) -> dict[str, Any]:
        self._plcs.trust(name, fingerprint)
        return self.status()

    # --- the window --------------------------------------------------------------------------

    def open_logs(self) -> None:
        self._logs.mkdir(parents=True, exist_ok=True)
        if sys.platform == "win32":
            os.startfile(self._logs)  # type: ignore[attr-defined]

    def save_report(self) -> str | None:
        """Save a problem report. Returns where, or None when nothing was saved."""
        self._notice = ""
        parts = []
        for name, part in self.status()["parts"].items():
            ended = "not started" if part["exit"] is None else f"ended with code {part['exit']}"
            parts.append(f"Part {name}: {'running' if part['running'] else ended}")
        try:
            content = problem_report(self._base, addresses=pairing.lan_addresses(), parts=parts)
            return self._save(content, file_name())
        except OSError as error:
            self._notice = f"Cannot save the report: {error}"
            return None

    def open_issue(self) -> None:
        webbrowser.open(ISSUE_URL)

    def minimise(self) -> None:
        self._window.minimize()

    def leave(self) -> None:
        self._leaving = True
        self._window.destroy()

    def _busy(self) -> bool:
        return self._client.connected or any(
            process.poll() is None for process in self._running.values()
        )

    def _closing(self) -> bool | None:
        """Ask on the page first while something runs. False keeps the window open."""
        if self._leaving or not self._busy() or one_window.windows_is_shutting_down():
            return None
        # The window waits for this answer, so the page is told from another thread.
        ask = threading.Thread(target=self._window.evaluate_js, args=("askToLeave()",), daemon=True)
        ask.start()
        return False

    def _stop_all(self) -> None:
        self._client.disconnect()
        for process in self._running.values():
            end(process)
        self._running.clear()


def _log_to_file(folder: Path) -> None:
    """The client part runs in this process; what goes wrong there is kept like the other parts' output."""
    folder.mkdir(parents=True, exist_ok=True)
    handler = logging.FileHandler(folder / "client.log", encoding="utf-8")
    handler.setFormatter(logging.Formatter("%(asctime)s %(levelname)s %(message)s"))
    handler.setLevel(logging.WARNING)
    logging.getLogger().addHandler(handler)


def run(base: Path, client: bool = False) -> None:
    """With `client`, connect to the last server at once and stay out of the way."""
    if (held := one_window.claim(base)) is None:
        one_window.bring_to_front()
        return
    import webview

    _log_to_file(base / "logs")
    panel = StartPanel(base)
    window = webview.create_window(
        one_window.WINDOW_TITLE,
        html=page(),
        js_api=panel,
        width=1040,
        height=760,
        min_size=(560, 520),
        background_color="#0a0c0f",
    )
    panel._window = window
    window.events.closing += panel._closing
    try:
        # The client connects once the window is there, and is then only in the way.
        begin = (lambda: panel._client.connect_by_itself(window.minimize)) if client else None
        webview.start(begin, gui="edgechromium", icon=str(ICON))
    finally:
        panel._stop_all()
        del held

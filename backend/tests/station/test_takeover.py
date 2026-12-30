"""The server standing in for a client PC, with the PLC as referee.

The scenarios use the same real processes as `test_outages.py`. Run with `-s` to follow each step:

    uv run pytest backend/tests/station/test_takeover.py -s
"""

import contextlib
import os
import signal
import socket
import sys
import threading
import time
from typing import Any, ClassVar

import pytest

from tests.station.plant_pcs import CYCLE, Plant, happens, until
from tests.station.plc_tags import SETPOINT, TANK
from tests.station.takeover_setup import CONTROL, TAKEOVER


class Cable:
    """A network cable between the client PC and the server that can be cut."""

    def __init__(self, origin: str) -> None:
        self._target = ("127.0.0.1", int(origin.rsplit(":", 1)[1]))
        self._listener = socket.create_server(("127.0.0.1", 0))
        self._ends: list[socket.socket] = []
        self.cut = False
        # Nothing arrives any more, but no connection is closed either: a real cable that was pulled.
        self.silent = False
        self.origin = f"http://127.0.0.1:{self._listener.getsockname()[1]}"
        threading.Thread(target=self._accept, daemon=True).start()

    def _accept(self) -> None:
        with contextlib.suppress(OSError):
            while True:
                near, _ = self._listener.accept()
                try:
                    if self.cut:
                        raise OSError
                    far = socket.create_connection(self._target, 5)
                except OSError:
                    near.close()
                    continue
                self._ends += [near, far]
                for source, sink in ((near, far), (far, near)):
                    threading.Thread(target=self._copy, args=(source, sink), daemon=True).start()

    def _copy(self, source: socket.socket, sink: socket.socket) -> None:
        with contextlib.suppress(OSError):
            while data := source.recv(65536):
                while self.silent:
                    time.sleep(0.05)
                sink.sendall(data)
        for end in (source, sink):
            end.close()

    def pull(self) -> None:
        self.cut = True
        ends, self._ends = self._ends, []
        for end in ends:
            with contextlib.suppress(OSError):
                end.shutdown(socket.SHUT_RDWR)

    def close(self) -> None:
        self.pull()
        self._listener.close()


def freeze(pid: int, on: bool) -> None:
    """Stop a process in its tracks, like a PC that hangs, or let it go on."""
    if sys.platform != "win32":
        os.kill(pid, signal.SIGSTOP if on else signal.SIGCONT)
        return
    import ctypes

    kernel, ntdll = ctypes.WinDLL("kernel32"), ctypes.WinDLL("ntdll")
    kernel.OpenProcess.restype = ctypes.c_void_p
    handle = ctypes.c_void_p(kernel.OpenProcess(0x0800, False, pid))
    assert handle.value
    result = (ntdll.NtSuspendProcess if on else ntdll.NtResumeProcess)(handle)
    kernel.CloseHandle(handle)
    assert result == 0


class Line(Plant):
    TAGS: ClassVar[list[dict[str, Any]]] = [SETPOINT, TANK, *CONTROL]
    PROJECT: ClassVar[dict[str, Any]] = {"program": CYCLE, "takeover": TAKEOVER}

    def __init__(self, root) -> None:
        super().__init__(root)
        self.cable = Cable(self.origin)
        self.client_origin = self.cable.origin

    def close(self) -> None:
        super().close()
        self.cable.close()

    def in_control(self) -> str:
        assert self.plc
        return ("nobody", "server", "client")[self.plc.plant.values["HmiOwner"]]

    def takeover(self) -> dict[str, Any]:
        return self.events("feed")["takeover"]

    def offered(self) -> dict[str, Any] | None:
        return self.takeover()["offer"]

    def decide(self, action: str) -> None:
        done = self.command({"kind": "takeover", "action": action})
        assert done.status_code == 200, done.text

    def server_run(self) -> str:
        return self.events("feed")["run"]["status"]

    def write(self, value: float):
        held = self.events("feed")["values"]["ua_setpoint"]
        return self.command(
            {"kind": "write", "id": "ua_setpoint", "value": value, "expected": held}
        )

    def setpoints(self, seconds: float) -> list[float]:
        """Every setpoint the PLC held during `seconds`, in order."""
        assert self.plc
        seen: list[float] = []
        end = time.monotonic() + seconds
        while time.monotonic() < end:
            value = self.plc.plant.values["TempSetpoint"]
            if not seen or seen[-1] != value:
                seen.append(value)
            time.sleep(0.02)
        return seen

    def choose(self, **settings: str) -> None:
        config = self.events("config")
        project = {**config["project"], "takeover": {**TAKEOVER, **settings}}
        body = {"kind": "save", "revision": config["revision"], "project": project}
        saved = self.command(body)
        assert saved.status_code == 200, saved.text

    def normal_day(self) -> None:
        self.cable.cut = self.cable.silent = False
        if self.server and self.project()["state"] == "running" and self.takeover()["holding"]:
            if self.offered():
                self.decide("dismiss")
            if self.server_run() == "running":
                assert self.command({"kind": "stop"}).status_code == 200
        super().normal_day()
        until("the PLC has the client in control", lambda: self.in_control() == "client")


@pytest.fixture(scope="module")
def shared(tmp_path_factory):
    line = Line(tmp_path_factory.mktemp("line"))
    try:
        line.set_up()
        yield line
    finally:
        with contextlib.suppress(Exception):
            print((line.root / "server.log").read_text(encoding="utf-8")[-4000:])
            print((line.root / "client.log").read_text(encoding="utf-8")[-4000:])
        line.close()


@pytest.fixture
def line(shared):
    shared.normal_day()
    return shared


def test_the_client_dies_and_an_operator_continues_its_sequence_on_the_server(line):
    refused = line.command({"kind": "write", "id": "ua_step", "value": 3, "expected": 0})
    assert refused.status_code == 400

    happens("The client PC loses power in the middle of the sequence")
    line.kill_client()
    until("the PLC puts the server in control", lambda: line.in_control() == "server")
    until("the server offers to continue", line.offered)
    offer = line.offered()
    assert offer["name"] == CYCLE["name"] and 1 <= offer["step"] <= 5 and offer["possible"]
    assert not offer["auto"]
    assert not line.setpoint_changes(3), "nothing moves before someone decides"
    assert line.write(50).status_code == 200
    print("    ok  operators can write the PLC again")

    happens("An operator presses Continue")
    line.decide("continue")
    assert line.server_run() == "running" and line.setpoint_changes()
    print("    ok  the sequence goes on, now on the server")

    happens("The client PC comes back while the server runs the sequence")
    line.start_client()
    until("the server sees the PC", lambda: line.listed()["online"])
    time.sleep(6)
    assert line.in_control() == "server" and line.server_run() == "running"
    refused = line.start_sequence()
    assert refused.status_code == 409 and "server is in control" in refused.text
    print("    ok  the PC waits; it cannot start a second run")

    happens("The sequence ends on the server")
    assert line.command({"kind": "stop"}).status_code == 200
    until("the server hands control back", lambda: line.in_control() == "client")
    until("the PC runs the sequence again", lambda: line.start_sequence().is_success)
    assert line.setpoint_changes()
    actions = "\n".join(line.activity())
    for action in (
        "Server took control",
        "Sequence interrupted",
        "Continued sequence",
        "Server handed back control",
    ):
        assert action in actions, action


def test_only_the_cable_to_the_server_is_cut(line):
    happens("The network between client PC and server goes down; both still reach the PLC")
    line.cable.pull()
    until("the server lost contact with the PC", lambda: not line.listed()["online"])
    for _ in range(4):
        assert line.setpoint_changes(3), "the PC keeps running its sequence"
        assert line.in_control() == "client" and not line.takeover()["holding"]
    refused = line.write(50)
    assert refused.status_code == 400, "a sequence is running, so nobody writes in between"
    print("    ok  the server leaves the PLC alone")
    line.cable.cut = False
    until("the PC is back in contact", lambda: line.listed()["online"])
    assert line.run_state() == "running"


def test_the_server_stops_answering(line):
    issued = line.ask("/api/sequence-hosts/line/grants", {"client": line.panel["client"]})
    assert line.local("POST", "/sequences/authorize", {"grant": issued["token"]}).is_success
    happens("The server goes silent without closing a connection")
    line.cable.silent = True
    try:
        end = time.monotonic() + 9
        while time.monotonic() < end:
            assert line.in_control() == "client" and line.run_state() == "running"
            time.sleep(0.2)
        assert line.setpoint_changes(), "the PC keeps running its sequence"
        pressed = time.monotonic()
        assert line.local("POST", "/sequences/stop", {"grant": issued["token"]}).is_success
        assert time.monotonic() - pressed < 2, "Stop does not wait for the server"
        assert line.run_state() == "stopped"
    finally:
        line.cable.silent = False
    until("the PC is back in contact", lambda: line.listed()["online"])


def test_the_client_dies_right_after_the_start(line):
    issued = line.ask("/api/sequence-hosts/line/grants", {"client": line.panel["client"]})
    stopped = line.local("POST", "/sequences/stop", {"grant": issued["token"]})
    assert stopped.status_code == 200, stopped.text
    until("the PLC knows nothing runs", lambda: line.plc.plant.values["HmiStep"] == 0)
    until("the server heard it", lambda: line.listed()["sequences"]["last"] == "stopped")

    happens("Someone starts the sequence again and the PC dies that very moment")
    assert line.start_sequence().status_code == 200
    line.kill_client()
    until("the server offers to continue", line.offered)
    assert line.offered()["step"] == 1
    line.decide("dismiss")


def test_a_client_that_hung_does_not_write_when_it_wakes_up(line):
    happens("The client PC freezes")
    freeze(line.panel["pid"], True)
    try:
        until("the PLC puts the server in control", lambda: line.in_control() == "server")
        until("the server offers to continue", line.offered)
        assert line.write(52).status_code == 200
        until("the PLC has the new value", lambda: line.setpoints(0.3) == [52])
    finally:
        happens("It wakes up, still in the middle of its sequence")
        freeze(line.panel["pid"], False)
    seen = line.setpoints(4)
    assert seen == [52], f"its old run writes nothing, but the PLC saw {seen}"
    assert line.plc.plant.values["TempSetpoint"] == 52
    assert line.run_state() == "failed"
    assert line.in_control() == "server"
    line.decide("dismiss")
    until("the server hands control back", lambda: line.in_control() == "client")


def test_the_server_restarts_while_it_stands_in(line):
    happens("The client PC dies and the server continues the sequence")
    line.kill_client()
    until("the server offers to continue", lambda: line.takeover()["offer"])
    line.decide("continue")
    until("the PLC knows the step", lambda: line.plc.plant.values["HmiStep"] > 0)

    happens("The server loses power too, and comes back")
    line.kill_server()
    assert not line.setpoint_changes()
    line.start_server()
    until(
        "the server is in control again and asks again",
        lambda: line.server_sees_plc() and line.offered(),
        60,
    )
    assert line.server_run() != "running"
    line.decide("continue")
    assert line.setpoint_changes()


def test_an_engineer_chose_to_continue_automatically(line):
    line.choose(resume="auto")
    try:
        until("the PC knows the setting", lambda: line.listed()["sequences"]["run"] == "running")
        happens("The client PC loses power")
        line.kill_client()
        until("the server continues by itself", lambda: line.server_run() == "running")
        assert line.setpoint_changes()
        assert any("by itself" in entry for entry in line.activity())
    finally:
        with contextlib.suppress(AssertionError):
            line.command({"kind": "stop"})
        line.choose()


def test_an_operator_decides_when_the_client_gets_control_back(line):
    line.choose(handBack="ask")
    try:
        happens("The client PC loses power and comes back")
        line.kill_client()
        until("the server is in control", lambda: line.takeover()["holding"])
        early = line.command({"kind": "takeover", "action": "return"})
        assert early.status_code == 400, "the PC is not back yet"
        if line.offered():
            line.decide("dismiss")
        line.start_client()
        until("the server says the PC is ready", lambda: line.takeover()["ready"])
        time.sleep(3)
        assert line.in_control() == "server", "nobody agreed yet"

        happens("An operator gives control back")
        line.decide("return")
        until("the PC is in control", lambda: line.in_control() == "client")
        assert any("handed back control" in entry for entry in line.activity())
    finally:
        line.choose()


def test_the_client_app_is_closed_normally(line):
    happens("Someone closes the client app")
    line.quit_client()
    until("the server is in control", lambda: line.takeover()["holding"])
    assert line.offered() is None, "its sequence was stopped, not interrupted"
    assert line.write(48).status_code == 200

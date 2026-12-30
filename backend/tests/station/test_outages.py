"""What happens on the plant floor when the server, a client PC or the PLC goes away.

A simulated PLC, a real projects server and a real client app run side by side, each server and
client in its own process, so ending one is the same as pulling its plug. Run with `-s` to follow
each step:

    uv run pytest backend/tests/station/test_outages.py -s
"""

import contextlib
import time

import pytest

from tests.station.plant_pcs import PROJECT, Plant, happens, until


@pytest.fixture(scope="module")
def shared(tmp_path_factory):
    plant = Plant(tmp_path_factory.mktemp("plant"))
    try:
        plant.set_up()
        yield plant
    finally:
        with contextlib.suppress(Exception):
            print((plant.root / "server.log").read_text(encoding="utf-8")[-4000:])
        plant.close()


@pytest.fixture
def plant(shared):
    shared.normal_day()
    return shared


def test_server_stops_and_the_client_carries_on(plant):
    happens("The server loses power")
    rows = plant.client_rows()
    plant.kill_server()
    assert plant.setpoint_changes(), "the client's sequence keeps writing the PLC"
    assert plant.run_state() == "running"
    until("the client keeps logging", lambda: plant.client_rows() > rows + 4)

    happens("The server comes back")
    plant.start_server()
    until(
        "the project starts and reconnects its PLC by itself",
        lambda: plant.project()["state"] == "running" and plant.server_sees_plc(),
        60,
    )
    until(
        "the server sees the sequence still running",
        lambda: plant.listed()["sequences"]["run"] == "running",
    )
    assert plant.run_state() == "running", "the restart never interrupted the run"
    assert plant.listed()["logging"]["cover"] is None, "the client logged all along"
    until(
        "the client sent what it logged meanwhile",
        lambda: plant.local("GET", "/status").json()["sync"]["pending"] <= 2,
        45,
    )
    until("the server's copy has no hole", lambda: plant.longest_gap("datalog") < 2, 15)
    assert any("Reconnected OPC UA after a restart" in line for line in plant.activity())


def test_client_stops_and_the_server_fills_in_until_it_returns(plant):
    happens("The client PC loses power in the middle of the sequence")
    plant.kill_client()
    until("the server marks it as lost", lambda: not plant.listed()["online"])
    until("the server logs in its place", plant.covering)
    assert plant.cover_files()
    assert plant.server_sees_plc(), "screens, alarms and history go on"
    assert not plant.setpoint_changes(), "nobody continues the sequence behind the operator's back"
    write = {"kind": "write", "id": "ua_setpoint", "value": 50, "expected": 45}
    refused = plant.command({**write, "expected": plant.events("feed")["values"]["ua_setpoint"]})
    assert refused.status_code == 400 and "Line PC" in refused.text
    print("    ok  manual PLC writes stay blocked: the server cannot know the PC is really off")

    happens("The client PC comes back")
    plant.start_client()
    until("the client logs again", plant.client_logs, 45)
    until("the server hands logging back", lambda: plant.listed()["logging"]["cover"] is None)
    assert plant.run_state() == "idle", "a run never resumes by itself"
    until("the server knows the PC is idle", lambda: plant.listed()["sequences"]["run"] == "idle")
    until("the operator can start the sequence again", lambda: plant.start_sequence().is_success)
    assert plant.setpoint_changes()
    actions = "\n".join(plant.activity())
    gap = plant.longest_gap("datalog", "datalog-cover")
    print(f"    ok  longest hole in the record: {gap:.1f} s")
    assert gap < 12
    assert "Server took over logging · " in actions and "Server ended stand-in logging" in actions


def test_both_stop_and_the_server_comes_back_first(plant):
    happens("The whole site loses power, except the PLC")
    plant.kill_server()
    plant.kill_client()
    time.sleep(1)  # A write that was already on its way may still arrive.
    assert not plant.setpoint_changes()

    happens("Only the server comes back")
    plant.start_server()
    until("the project runs again with its PLC", plant.server_sees_plc, 60)
    until("the server logs for the PC that is still off", plant.covering)

    happens("The client PC comes back")
    plant.start_client()
    until("the client logs again", plant.client_logs, 45)
    until("the server hands logging back", lambda: plant.listed()["logging"]["cover"] is None)


def test_plc_stops_and_both_reconnect(plant):
    happens("The PLC goes away")
    plant.stop_plc()
    until("the sequence fails instead of writing blindly", lambda: plant.run_state() == "failed")
    until("the server shows the PLC as lost", lambda: plant.project()["opc"] != "online")

    happens("The PLC comes back")
    plant.start_plc()
    until("the server reads the PLC again", plant.server_sees_plc, 60)
    rows = plant.client_rows()
    until("the client logs again", lambda: plant.client_rows() > rows, 60)
    until("the server hands logging back", lambda: plant.listed()["logging"]["cover"] is None)
    assert plant.run_state() == "failed", "a run never resumes by itself"
    assert not plant.setpoint_changes()


def test_client_app_is_closed_normally(plant):
    happens("Someone closes the client app")
    plant.quit_client()
    assert not plant.setpoint_changes(), "closing the app stops its sequence"
    until("the server logs in its place", plant.covering)

    happens("The PC is retired: an engineer ends the stand-in logging")
    forgotten = plant.ask(
        "/api/clients/forget", {"project": PROJECT, "client": plant.panel["client"]}
    )
    assert forgotten[0]["projects"][0]["logging"] is None
    files = plant.cover_files()
    time.sleep(2)
    sizes = [file.stat().st_size for file in files]
    time.sleep(2)
    assert [file.stat().st_size for file in files] == sizes, "stand-in logging ended"

"""Finding every variable of a PLC at once."""

import socket
from types import SimpleNamespace

import pytest
from asyncua import Client, Server, ua

from station.core.wire import InputError
from station.opc import find as find_module
from station.opc.find import find_variables
from tests.station.conftest import Loop


def _port():
    with socket.socket() as probe:
        probe.bind(("127.0.0.1", 0))
        return probe.getsockname()[1]


async def _plc(url):
    server = Server()
    await server.init()
    server.set_endpoint(url)
    space = await server.register_namespace("urn:test")
    plant = await server.nodes.objects.add_folder(space, "Plant")
    boiler = await plant.add_folder(space, "Boiler")
    level = await boiler.add_variable(space, "Level", 4.5)
    await level.add_property(0, "EURange", ua.Range(Low=2.0, High=8.0))
    await level.add_property(
        0, "EngineeringUnits", ua.EUInformation(DisplayName=ua.LocalizedText("bar"))
    )
    await boiler.add_variable(space, "Running", True)
    await boiler.add_variable(space, "Name", "Boiler 1")
    await boiler.add_variable(space, "Curve", [1, 2, 3])
    # A structure: the variable itself is no number, its fields are.
    motor = await plant.add_variable(space, "Motor", "struct")
    await motor.add_variable(space, "Speed", 1450)
    # The same variable below a second folder is one tag, not two.
    alarms = await plant.add_folder(space, "Shortcuts")
    await alarms.add_reference(level.nodeid, ua.NodeId(ua.ObjectIds.Organizes))
    many = await server.nodes.objects.add_folder(space, "Many")
    for number in range(130):
        await many.add_variable(space, f"T{number}", number)
    await server.start()
    return server, plant.nodeid.to_string()


@pytest.fixture(scope="module")
def plc():
    loop = Loop()
    url = f"opc.tcp://127.0.0.1:{_port()}/"
    server, plant = loop.run(_plc(url))
    client = Client(url)
    loop.run(client.connect())
    link = SimpleNamespace(
        _client=client, _source={"tags": []}, _browsing=False, own_status={"state": "online"}
    )
    try:
        yield SimpleNamespace(
            link=link, plant=plant, find=lambda node: loop.run(find_variables(link, node))
        )
    finally:
        loop.run(client.disconnect())
        loop.run(server.stop())


def test_finds_nested_variables_with_their_range_and_unit(plc):
    result = plc.find(plc.plant)
    items = {item["label"]: item for item in result["items"]}
    assert set(items) == {"Level", "Running", "Speed"}
    assert result["skipped"] == 3 and result["truncated"] is False
    level = {key: items["Level"][key] for key in ("path", "type", "min", "max", "unit")}
    assert level == {"path": "Boiler", "type": "number", "min": 2.0, "max": 8.0, "unit": "bar"}
    assert items["Running"]["type"] == "boolean" and "min" not in items["Running"]
    assert items["Speed"]["path"] == "Motor"


def test_searches_the_whole_plc_without_the_servers_own_values(plc):
    result = plc.find("i=85")
    assert len(result["items"]) == 133 and result["truncated"] is False
    assert not any(item["path"].startswith("Server") for item in result["items"])
    assert plc.link._browsing is False


def test_stops_at_the_limit_and_says_so(plc, monkeypatch):
    monkeypatch.setattr(find_module, "MAX_FOUND", 40)
    result = plc.find("i=85")
    assert result["truncated"] is True
    assert len(result["items"]) + result["skipped"] == 40


def test_asks_less_at_a_time_when_the_plc_allows_fewer(plc, monkeypatch):
    uaclient = plc.link._client.uaclient
    read = uaclient.read
    sizes = []

    async def limited(params):
        sizes.append(len(params.NodesToRead))
        if len(params.NodesToRead) > 10:
            raise ua.UaStatusCodeError(ua.StatusCodes.BadTooManyOperations)
        return await read(params)

    monkeypatch.setattr(uaclient, "read", limited)
    assert len(plc.find("i=85")["items"]) == 133
    assert max(sizes) > 10 and min(sizes) <= 10


def test_refuses_without_a_connection_or_during_another_search(plc):
    with pytest.raises(InputError):
        plc.find("not a node")
    with pytest.raises(InputError, match="Could not search"):
        plc.find("ns=2;s=Missing")
    plc.link._browsing = True
    try:
        with pytest.raises(InputError, match="Connect first"):
            plc.find("i=85")
    finally:
        plc.link._browsing = False

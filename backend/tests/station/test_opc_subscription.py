"""How values arrive: subscriptions, deadbands and what happens without them."""

import asyncio
from datetime import UTC, datetime
from types import SimpleNamespace

import pytest
from asyncua import ua
from asyncua.server.monitored_item_service import MonitoredItemService

from simulators.opcua.server import DemoServer
from station.opc import OpcLink
from station.opc import session as session_module
from station.opc import watch as watch_module
from station.opc.mapping import DEMO_ENDPOINTS
from tests.station.conftest import equal, spare_port, wait_for
from tests.station.opc_setup import TANK

SETPOINT = {
    **TANK,
    "id": "ua_setpoint",
    "label": "Setpoint",
    "min": 35,
    "max": 65,
    "node": "ns=1;s=TempSetpoint",
}


BAND = {
    **TANK,
    "id": "ua_band",
    "label": "Hysteresis",
    "min": 1,
    "max": 10,
    "node": "ns=1;s=Hysteresis",
}


@pytest.fixture
def plant(tmp_path, loop, monkeypatch):
    """An anonymous demo PLC on a spare port, treated like the built-in demo endpoints, and a ticking link."""
    demo = loop.run(DemoServer(spare_port(), tmp_path).start())
    monkeypatch.setattr(session_module, "DEMO_ENDPOINTS", (*DEMO_ENDPOINTS, demo.endpoint))
    link = OpcLink([demo.endpoint], tmp_path / "client")

    async def ticking():
        while True:
            link.tick()
            await asyncio.sleep(0.05)

    ticker = loop.call(lambda: asyncio.get_running_loop().create_task(ticking()))

    def connect(tags):
        loop.call(lambda: link.connect({"endpoint": demo.endpoint, "tags": tags}))
        wait_for(lambda: equal(link.status["state"], "online", link.status["message"]), timeout=15)

    def set_value(name, value):
        variant = ua.Variant(float(value), ua.VariantType.Double)
        stamp = datetime.now(UTC)
        loop.run(
            demo.server.write_attribute_value(
                ua.NodeId(name, 1),
                ua.DataValue(variant, SourceTimestamp=stamp, ServerTimestamp=stamp),
            )
        )

    def count_reads():
        client, reads = link._client, []
        original = client.uaclient.read

        async def counted(params):
            reads.append(params)
            return await original(params)

        client.uaclient.read = counted
        return reads

    yield SimpleNamespace(
        demo=demo, link=link, connect=connect, set=set_value, count_reads=count_reads
    )
    loop.call(ticker.cancel)
    loop.run(link.shut_down())
    loop.run(demo.stop())


def test_values_arrive_by_subscription_and_unmonitorable_items_are_read_instead(plant):
    missing = {**TANK, "id": "ua_missing", "node": "ns=1;s=Missing"}
    plant.connect([SETPOINT, BAND, missing])
    assert plant.link.mode == "subscription"
    assert plant.link.values == {"ua_setpoint": 50.0, "ua_band": 4.0}
    assert "BadNodeIdUnknown" in plant.link.status["faults"]["ua_missing"]
    assert [tag["id"] for tag in plant.link._watch.polled] == ["ua_missing"]
    reads = plant.count_reads()
    plant.set("TempSetpoint", 57.5)
    wait_for(lambda: equal(plant.link.values.get("ua_setpoint"), 57.5))
    mark = plant.link.quality["ua_setpoint"]
    assert mark["good"] is True and mark["status"] == "Good" and isinstance(mark["sourceAt"], int)
    first = plant.link.status["lastRead"]
    wait_for(lambda: equal(plant.link.status["lastRead"] > first, True))
    assert reads and all(
        [item.NodeId.Identifier for item in r.NodesToRead] == ["Missing"] for r in reads
    )


def test_a_deadband_holds_small_changes_back_at_the_server(plant):
    plant.connect([{**SETPOINT, "deadband": 5}, BAND])
    reads = plant.count_reads()
    plant.set("TempSetpoint", 54)
    plant.set("Hysteresis", 4.5)
    wait_for(lambda: equal(plant.link.values.get("ua_band"), 4.5))
    seen = plant.link.status["lastRead"]
    wait_for(lambda: equal(plant.link.status["lastRead"] > seen, True))
    assert plant.link.values["ua_setpoint"] == 50.0
    plant.set("TempSetpoint", 55.5)
    wait_for(lambda: equal(plant.link.values.get("ua_setpoint"), 55.5))
    assert reads == []


def test_a_refused_deadband_filter_falls_back_to_the_item_without_one(plant, monkeypatch):
    create = MonitoredItemService._create_data_change_monitored_item

    async def refuse_filters(self, params, read_denial):
        if not params.RequestedParameters.Filter:
            return await create(self, params, read_denial)
        return ua.MonitoredItemCreateResult(
            StatusCode=ua.StatusCode(ua.StatusCodes.BadMonitoredItemFilterUnsupported)
        )

    monkeypatch.setattr(MonitoredItemService, "_create_data_change_monitored_item", refuse_filters)
    plant.connect([{**SETPOINT, "deadband": 5}])
    assert plant.link.mode == "subscription" and plant.link._watch.polled == []
    reads = plant.count_reads()
    plant.set("TempSetpoint", 51)
    wait_for(lambda: equal(plant.link.values.get("ua_setpoint"), 51.0))
    assert reads == []


def test_a_refused_item_is_retried_until_the_server_monitors_it(plant, monkeypatch):
    monkeypatch.setattr(watch_module, "RETRY_START", 0.05)
    monkeypatch.setattr(watch_module, "RETRY_CAP", 0.05)
    create = MonitoredItemService._create_data_change_monitored_item
    refused = {"left": 1}

    async def refuse_once(self, params, read_denial):
        if refused["left"] and params.ItemToMonitor.NodeId.Identifier == "TempSetpoint":
            refused["left"] -= 1
            return ua.MonitoredItemCreateResult(
                StatusCode=ua.StatusCode(ua.StatusCodes.BadNodeIdUnknown)
            )
        return await create(self, params, read_denial)

    monkeypatch.setattr(MonitoredItemService, "_create_data_change_monitored_item", refuse_once)
    plant.connect([SETPOINT, BAND])
    assert [tag["id"] for tag in plant.link._watch.polled] == ["ua_setpoint"]
    wait_for(lambda: equal(plant.link._watch.polled, []))
    reads = plant.count_reads()
    plant.set("TempSetpoint", 58)
    wait_for(lambda: equal(plant.link.values.get("ua_setpoint"), 58.0))
    assert reads == []


def test_a_server_that_refuses_subscriptions_is_polled(plant):
    plant.demo.server.iserver.max_subscriptions = 0
    plant.connect([SETPOINT, BAND])
    assert plant.link.mode == "polling"
    assert "polling" in plant.link.status["message"]
    reads = plant.count_reads()
    plant.set("TempSetpoint", 61)
    wait_for(lambda: equal(plant.link.values.get("ua_setpoint"), 61.0))
    assert len(reads[0].NodesToRead) == 2


def test_a_write_reads_back_over_a_subscription_and_the_session_survives_a_rebind(plant, loop):
    plant.connect([{**SETPOINT, "writable": True}])
    assert loop.run(plant.link.write("ua_setpoint", 45.5)) == 45.5
    assert plant.link.values["ua_setpoint"] == 45.5
    wait_for(lambda: equal(plant.link.values.get("ua_setpoint"), 45.5))
    loop.call(lambda: plant.link.update({"endpoint": plant.demo.endpoint, "tags": [BAND]}))
    wait_for(lambda: equal(plant.link.values, {"ua_band": 4.0}))
    plant.set("Hysteresis", 6)
    wait_for(lambda: equal(plant.link.values, {"ua_band": 6.0}))
    assert plant.link.mode == "subscription" and plant.demo.sessions == 1


def test_pushed_values_update_without_waiting_for_the_refresh(plant):
    plant.link.poll_ms = 5000
    plant.connect([SETPOINT])
    plant.set("TempSetpoint", 52.5)
    wait_for(lambda: equal(plant.link.values.get("ua_setpoint"), 52.5))


def test_unneeded_tags_ride_the_slow_subscription(plant):
    plant.connect([SETPOINT, BAND])
    plant.link.prefer(frozenset({"ua_setpoint"}))
    wait_for(lambda: equal(plant.link._slow is not None, True))
    assert plant.link._watch is not None
    plant.set("Hysteresis", 5.5)
    wait_for(lambda: equal(plant.link.values.get("ua_band"), 5.5), timeout=8)

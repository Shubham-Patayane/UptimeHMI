import asyncio

import pytest
from asyncua import Client, ua

from simulators.opcua.server import DemoServer
from simulators.plcs.heating import Heating
from tests.station.conftest import spare_port


def _until(plant, condition, seconds, dt=0.25):
    for _ in range(round(seconds / dt)):
        plant.step(dt)
        if condition(plant.values):
            return
    raise AssertionError(f"not reached within {seconds} s: {plant.values}")


def test_heat_pump_heats_to_setpoint_then_cycles_within_the_hysteresis_band():
    plant = Heating(1)
    plant.taps = False
    plant.step(0.25)
    assert plant.values["HeatPumpRunning"] and 0 < plant.values["Cop"] <= 6
    _until(plant, lambda v: not v["HeatPumpRunning"], 3600)
    assert 50 <= plant.values["TankTemp"] < 51.5
    starts, running, lowest = 0, False, 90.0
    for _ in range(4 * 7200):
        plant.step(0.25)
        starts += plant.values["HeatPumpRunning"] and not running
        running = plant.values["HeatPumpRunning"]
        lowest = min(lowest, plant.values["TankTemp"])
        assert plant.values["TankTemp"] < 51.5
    assert starts >= 1 and lowest > 42  # just below the band after a cold makeup refill
    plant.write("HeatPumpEnable", False)
    plant.step(0.25)
    assert not plant.values["HeatPumpRunning"]
    plant.run(120)
    assert plant.values["HeatPumpPower"] < 0.1 and plant.values["Cop"] == 0


def test_tap_draws_replace_hot_water_with_cold_mains():
    drawn, idle = Heating(7), Heating(7)
    idle.taps = False
    demand = []
    for plant in (drawn, idle):
        plant.write("HeatPumpEnable", False)
    for _ in range(4 * 900):
        drawn.step(0.25)
        idle.step(0.25)
        demand.append(drawn.values["TapDemand"])
    assert 0 <= min(demand) and max(demand) <= 20 and max(demand) > 3
    assert drawn.values["TankTemp"] < idle.values["TankTemp"] - 2


def test_over_temperature_trips_the_heat_pump_and_immersion():
    plant = Heating(1)
    plant.taps = False
    plant.write("ImmersionEnable", True)
    plant.step(0.25)
    assert plant.values["HeatPumpRunning"] and plant.values["ImmersionOn"]
    plant.values["TankTemp"] = 80.0
    plant.step(0.25)
    plant.step(0.25)
    v = plant.values
    assert v["OverTemp"] and not v["HeatPumpRunning"] and not v["ImmersionOn"]
    plant.values["TankTemp"] = 74.0
    plant.step(0.25)
    assert not plant.values["OverTemp"]


def test_makeup_refills_low_level_stops_the_circulation_pump():
    plant = Heating(1)
    plant.taps = False
    plant.values["TankLevel"] = 84.0
    plant.step(0.25)
    assert plant.values["MakeupValveOpen"]
    _until(plant, lambda v: not v["MakeupValveOpen"], 1200)
    assert plant.values["TankLevel"] >= 95
    plant.write("AutoMakeup", False)
    plant.values["TankLevel"] = 19.0
    plant.run(30)
    v = plant.values
    assert (
        v["LowLevel"]
        and not v["CircPumpRunning"]
        and not v["MakeupValveOpen"]
        and v["LoopFlow"] < 0.1
    )


def test_loop_return_cools_more_as_the_flow_drops():
    plant = Heating(1)
    plant.taps = False
    plant.write("CircPumpSpeed", 100)
    plant.run(120)
    assert plant.values["LoopFlow"] == pytest.approx(40, abs=0.1)
    fast = plant.values["SupplyTemp"] - plant.values["ReturnTemp"]
    plant.write("CircPumpSpeed", 10)
    plant.run(120)
    assert plant.values["LoopFlow"] == pytest.approx(4, abs=0.1)
    assert plant.values["SupplyTemp"] - plant.values["ReturnTemp"] > 3 * fast > 0


def test_writes_outside_a_range_are_refused():
    heating = Heating()
    for name, value in (
        ("TempSetpoint", 34.9),
        ("TempSetpoint", 65.1),
        ("Hysteresis", 0.5),
        ("CircPumpSpeed", 101),
        ("TankTemp", 50),
        ("TempSetpoint", float("nan")),
    ):
        with pytest.raises(ValueError):
            heating.write(name, value)
    heating.write("TempSetpoint", 65)


def test_live_server_refuses_out_of_range_writes_and_runs_the_plc_logic(tmp_path, loop):
    heating = loop.run(DemoServer(spare_port(), tmp_path, seed=1).start())

    async def drive():
        async with Client(heating.endpoint) as client:
            setpoint, enable = client.get_node(
                ua.NodeId.from_string("ns=1;s=TempSetpoint")
            ), client.get_node(ua.NodeId.from_string("ns=1;s=HeatPumpEnable"))
            assert (
                await client.get_node(
                    ua.NodeId.from_string("ns=1;s=TankTemp")
                ).read_data_type_as_variant_type()
                == ua.VariantType.Double
            )
            with pytest.raises(ua.uaerrors.BadOutOfRange):
                await setpoint.write_value(80.0, ua.VariantType.Double)
            with pytest.raises(ua.uaerrors.BadNotWritable):
                await client.get_node(ua.NodeId.from_string("ns=1;s=TankTemp")).write_value(
                    50.0, ua.VariantType.Double
                )
            items = [("TempSetpoint", 99.0), ("Hysteresis", 5.0), ("TankTemp", 1.0)]
            params = ua.WriteParameters(
                NodesToWrite=[
                    ua.WriteValue(
                        NodeId=ua.NodeId(name, 1),
                        AttributeId=ua.AttributeIds.Value,
                        Value=ua.DataValue(Value=ua.Variant(value, ua.VariantType.Double)),
                    )
                    for name, value in items
                ]
            )
            statuses = [status.value for status in await client.uaclient.write(params)]
            assert statuses == [
                ua.StatusCodes.BadOutOfRange,
                ua.StatusCodes.Good,
                ua.StatusCodes.BadNotWritable,
            ]
            await setpoint.write_value(55.0, ua.VariantType.Double)
            await enable.write_value(False, ua.VariantType.Boolean)
            await asyncio.sleep(0.3)
            assert (
                heating.plant.values["TempSetpoint"] == 55.0
                and heating.plant.values["Hysteresis"] == 5.0
            )
            assert (
                await client.get_node(ua.NodeId.from_string("ns=1;s=HeatPumpRunning")).read_value()
                is False
            )

    try:
        loop.run(drive())
    finally:
        loop.run(heating.stop())

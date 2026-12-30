"""Which readings become rows: only new ones, at the chosen rate."""

from station.client.logger import (
    Resampler,
)
from station.core import wire
from station.opc import DEFAULT_POLL_MS
from station.runtime import sampler as sampler_module
from station.runtime.app import Runtime
from tests.station.conftest import wait_for
from tests.station.datalog_setup import ensure, update


def test_rows_hold_only_new_readings_so_a_slow_source_is_never_duplicated():
    resampler = Resampler(["level", "ua_p"], 10)
    updates = [
        update(
            i + 1,
            1020 + i * 100,
            {"level": i // 5, "ua_p": i},
            {"level": 1000 + i // 5 * 500, "ua_p": 1000 + i * 100},
        )
        for i in range(10)
    ]
    rows = resampler.feed(updates, 1950)
    assert len(rows) == 9
    assert rows[0][:2] == (1100, [0, 0])
    assert rows[1][:2] == (1200, [None, 1])
    assert rows[5][:2] == (1600, [1, 5])
    assert resampler.blank == 7
    held = resampler.feed([], 2000)
    assert held[0][:2] == (2000, [None, 9])
    assert (
        resampler.feed(
            [update(11, 2050, {"level": 1, "ua_p": 9}, {"level": 1500, "ua_p": 1900})], 2200
        )
        == []
    )


def test_a_lower_rate_keeps_the_latest_reading_in_each_interval():
    resampler = Resampler(["level"], 1)
    updates = [update(i, 1020 + i * 500, {"level": i}, {"level": 1000 + i * 500}) for i in range(4)]
    rows = resampler.feed(updates, 3000)
    assert [row[:2] for row in rows] == [(2000, [1]), (3000, [3])]


def test_sampler_stamps_each_tag_with_its_source_and_reads_opc_faster_only_on_demand(
    loop, monkeypatch
):
    monkeypatch.setattr(sampler_module, "DEMAND_MS", 400)
    runtime = loop.call(lambda: Runtime(":memory:"))
    opc = runtime.station.opc
    try:
        first = loop.call(lambda: runtime.sampler.read(0, 10, ""))
        assert first["updates"] == []
        assert first["sources"] == {"simulator": 2, "opc": None, "opcState": "off"}
        wait_for(lambda: ensure(opc.poll_ms == 100))

        def tick():
            runtime.station.tick()
            runtime.ticked_at = max(wire.now(), runtime.ticked_at + 1)

        loop.call(tick)
        second = loop.call(lambda: runtime.sampler.read(first["seq"], 10, first["epoch"]))
        latest = second["updates"][-1]
        assert latest["sources"]["level"] == runtime.ticked_at
        assert latest["values"] == runtime.station.values
        assert (
            loop.call(lambda: runtime.sampler.read(second["seq"], 10, first["epoch"]))["updates"]
            == []
        )
        assert (
            loop.call(lambda: runtime.sampler.read(first["seq"], 10, "restarted"))["updates"] == []
        )
        wait_for(lambda: ensure(opc.poll_ms == DEFAULT_POLL_MS))
    finally:
        loop.run(runtime.close())

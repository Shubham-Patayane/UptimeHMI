"""How numbers fit into Modbus registers."""

import pytest

from station.core.wire import InputError
from station.opc.modbus import decode, encode, parse_modbus, plan
from tests.station.modbus_setup import PUMP, number


@pytest.mark.parametrize(
    ("settings", "words", "value"),
    [
        ({}, [65535], 65535),
        ({"format": "int16"}, [0xFFFE], -2),
        ({"format": "int16", "scale": 0.1}, [253], 25.3),
        ({"scale": 0.1, "offset": -40}, [653], 25.3),
        ({"format": "uint32"}, [1, 2], 65538),
        ({"format": "int32"}, [0xFFFF, 0xFFFF], -1),
        ({"format": "float32"}, [0x41A9, 0x999A], 21.2),
    ],
)
@pytest.mark.parametrize("order", ["high", "low"])
def test_numbers_survive_the_way_to_the_registers_and_back(settings, words, value, order):
    source = parse_modbus(
        {
            "host": "plc",
            "port": 502,
            "wordOrder": order,
            "tags": [number("mb_n", "holding", 0, min=-1e9, writable=True, **settings)],
        }
    )
    [tag] = source["tags"]
    held = words if order == "high" else words[::-1]
    assert decode(tag, held, order) == value
    assert encode(tag, value, order) == held


def test_values_that_do_not_fit_are_refused_and_never_rounded_silently():
    [tag] = parse_modbus(
        {
            "host": "plc",
            "port": 502,
            "tags": [number("mb_n", "holding", 0, scale=0.5, writable=True)],
        }
    )["tags"]
    assert encode(tag, 2.5, "high") == [5]
    with pytest.raises(InputError, match=r"steps of 0\.5"):
        encode(tag, 2.3, "high")
    with pytest.raises(InputError, match="does not fit"):
        encode(tag, 40_000, "high")
    float_tag = {**tag, "format": "float32", "scale": 1}
    assert decode(float_tag, [0x7FC0, 0], "high") is None, "not a number is no reading"


@pytest.mark.parametrize(
    ("tag", "reason"),
    [
        (number("mb_a", "input", 0, writable=True), "only holding registers and coils"),
        (number("mb_a", "holding", 65535, format="float32"), "two registers"),
        (number("mb_a", "holding", 0, scale=0), "scale"),
        (number("mb_a", "holding", 0, format="text"), "number format"),
        (number("mb_a", "holding", 70000), "0 to 65535"),
        ({**PUMP, "table": "holding", "bit": 16, "writable": False}, "bit"),
        ({**PUMP, "table": "holding", "bit": 1}, "only be read"),
    ],
)
def test_impossible_tags_are_refused_with_a_reason(tag, reason):
    with pytest.raises(InputError, match=reason):
        parse_modbus({"host": "plc", "port": 502, "tags": [tag]})


@pytest.mark.parametrize("host", ["", "a b", "http://plc", "plc/x", "plc\n", "plç"])
def test_only_plain_device_addresses_are_accepted(host):
    with pytest.raises(InputError, match="device address"):
        parse_modbus({"host": host, "port": 502, "tags": []})


def test_neighbours_are_read_together_and_gaps_are_not_bridged():
    tags = parse_modbus(
        {
            "host": "plc",
            "port": 502,
            "tags": [
                number("mb_c", "holding", 12),
                number("mb_a", "holding", 10, format="float32"),
                number("mb_far", "holding", 14),
                number("mb_in", "input", 13),
                *(number(f"mb_{i}", "input", 1000 + i) for i in range(150)),
            ],
        }
    )["tags"]
    asked = [(table, first, count) for table, first, count, _ in plan(tags)]
    assert asked == [
        ("holding", 10, 3),
        ("holding", 14, 1),
        ("input", 13, 1),
        ("input", 1000, 100),
        ("input", 1100, 50),
    ]

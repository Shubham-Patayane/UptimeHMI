"""Virtual tags: their expressions, their checks and their values."""

import json
from pathlib import Path

import pytest

from station.automation.checks import LIMITS
from station.automation.script_rules import parse_scripts
from station.automation.virtual_tags import (
    evaluate_virtual,
    parse_virtual_tags,
    virtual_signals,
)
from station.core import wire
from station.core.expressions import ExpressionError, evaluate_parsed, number_text, parse_expression
from station.core.project import DEMO_PROJECT, parse_project
from station.core.tags import TAGS
from station.opc.mapping import empty_source
from station.runtime.station import Station
from tests.station.automation_setup import SETPOINT, calc
from tests.station.conftest import ENGINEER

VECTORS = json.loads(
    (Path(__file__).parents[3] / "contracts" / "vectors" / "expression-vectors.json").read_text(
        "utf-8"
    )
)


def evaluated(expression: str):
    try:
        return evaluate_parsed(parse_expression(expression), VECTORS["values"])
    except ExpressionError, RecursionError:
        return None


def test_expressions_match_the_shared_vectors_value_for_value():
    for expression, expected in VECTORS["cases"]:
        actual = evaluated(expression)
        assert wire.type_of(actual) == wire.type_of(expected) and actual == expected, expression


def test_virtual_schema_matches_the_shared_vectors():
    shared = json.loads(
        (Path(__file__).parents[3] / "contracts" / "vectors" / "virtual-vectors.json").read_text(
            "utf-8"
        )
    )
    tags = parse_virtual_tags(shared["virtualTags"], TAGS)
    assert tags == shared["parsedTags"]
    assert evaluate_virtual(tags, shared["values"]) == shared["evaluated"]
    assert (
        parse_scripts(shared["scripts"], [*TAGS, *virtual_signals(tags)]) == shared["parsedScripts"]
    )
    for invalid, message in shared["invalidTags"]:
        with pytest.raises(ValueError) as error:
            parse_virtual_tags(invalid, TAGS)
        assert str(error.value) == message
    for invalid, message in shared["invalidScripts"]:
        with pytest.raises(ValueError) as error:
            parse_scripts([invalid], TAGS)
        assert str(error.value) == message


def test_numbers_format_as_javascript_formats_them():
    cases = [
        (0.0, "0"),
        (-0.0, "0"),
        (1.0, "1"),
        (72.5, "72.5"),
        (1e21, "1e+21"),
        (1e20, "100000000000000000000"),
        (1e-7, "1e-7"),
        (1.5e-7, "1.5e-7"),
        (0.000001, "0.000001"),
        (123e-20, "1.23e-18"),
        (-2.5, "-2.5"),
        (2**53, "9007199254740992"),
        (0.1 + 0.2, "0.30000000000000004"),
        (float("inf"), "Infinity"),
    ]
    for value, text in cases:
        assert number_text(value) == text


def test_legacy_projects_parse_unchanged_with_empty_defaults():
    parsed = parse_project(DEMO_PROJECT)
    assert parsed["virtualTags"] == [] and parsed["scripts"] == []
    assert parse_project(parsed) == parsed


def test_virtual_tags_validate_ids_ranges_decimals_and_references():
    tags = parse_virtual_tags(
        [
            calc("calc_total", "level + flow", decimals=1),
            {**calc("calc_on", "pump && !drain"), "type": "boolean", "min": 5, "max": 2},
        ],
        TAGS,
    )
    assert tags[0]["decimals"] == 1 and "decimals" not in tags[1]
    assert (tags[1]["min"], tags[1]["max"]) == (0, 1)
    for invalid, message in [
        (calc("total", "1"), "calc_name"),
        (calc("calc_a-b", "1"), "calc_name"),
        (calc("calc_x", "1", min=100), "range"),
        (calc("calc_x", "missing"), "unknown tag missing"),
        (calc("calc_x", "1 +"), "Unexpected end"),
        (calc("calc_x", "1", decimals=7), "decimals"),
        (calc("calc_x", "1", decimals=None), "decimals"),
        ({**calc("calc_x", "pump"), "type": "boolean", "decimals": 1}, "decimals"),
        (calc("calc_x", "x" * (LIMITS["expression"] + 1)), "up to"),
        (calc("calc_x", "1\n"), "printable"),
        ({**calc("calc_x", "1"), "type": "string"}, "number or boolean"),
        (calc("calc_x", "1", label=" "), "label"),
    ]:
        with pytest.raises(ValueError, match=message):
            parse_virtual_tags([invalid], TAGS)
    with pytest.raises(ValueError, match="calc_name"):
        parse_virtual_tags([calc("calc_x", "1"), calc("calc_x", "2")], TAGS)
    with pytest.raises(ValueError, match="up to 64"):
        parse_virtual_tags([calc(f"calc_{i}", "1") for i in range(LIMITS["tags"] + 1)], TAGS)


def test_cycles_between_virtual_tags_are_rejected_at_parse_time():
    with pytest.raises(ValueError, match="cycle: calc_self → calc_self"):
        parse_virtual_tags([calc("calc_self", "calc_self + 1")], TAGS)
    with pytest.raises(ValueError, match="cycle: calc_a → calc_b → calc_c → calc_a"):
        parse_virtual_tags(
            [calc("calc_a", "calc_b"), calc("calc_b", "{calc_c}"), calc("calc_c", "calc_a * 2")],
            TAGS,
        )
    chain = parse_virtual_tags(
        [calc("calc_c", "calc_b + 1"), calc("calc_b", "calc_a + 1"), calc("calc_a", "1")], TAGS
    )
    assert evaluate_virtual(chain, {}) == {"calc_a": 1, "calc_b": 2, "calc_c": 3}


def test_unavailable_inputs_propagate_and_never_become_zero():
    tags = parse_virtual_tags(
        [
            calc("calc_ratio", "level / flow", decimals=2),
            calc("calc_twice", "calc_ratio * 2"),
            calc("calc_plc", "{ua_setpoint} + 1"),
            {**calc("calc_high", "level > 50"), "type": "boolean"},
            calc("calc_wrong", "level > 50"),
            calc("calc_text", '"a" + level'),
        ],
        [*TAGS, SETPOINT],
    )
    values = {"level": 50, "flow": 3}
    assert evaluate_virtual(tags, values) == {
        "calc_ratio": 16.67,
        "calc_twice": 33.34,
        "calc_high": False,
    }
    assert evaluate_virtual(tags, {"level": 50, "flow": 0}) == {"calc_high": False}
    assert evaluate_virtual(tags, {"level": float("nan"), "flow": 1}) == {}
    assert evaluate_virtual(tags, {**values, "ua_setpoint": 4})["calc_plc"] == 5
    # A reading that happens to carry a virtual tag's ID never feeds the calculation.
    assert evaluate_virtual(tags, {**values, "calc_ratio": 99})["calc_twice"] == 33.34


def test_station_values_include_virtual_tags_and_catalog_entries_are_read_only():
    station = Station(":memory:")
    try:
        virtual = [calc("calc_room", "100 - level"), calc("calc_plc", "{ua_setpoint} * 2")]
        project = {
            **station.project,
            "opc": {**empty_source(), "tags": [SETPOINT]},
            "virtualTags": virtual,
        }
        station.command(
            ENGINEER, {"kind": "save", "revision": station.config["revision"], "project": project}
        )
        values = station.values
        assert values["calc_room"] == 100 - values["level"]
        assert "calc_plc" not in values  # OPC UA is offline: unavailable, not 0
        assert all(
            not signal["writable"] for signal in virtual_signals(station.project["virtualTags"])
        )
        alarm = {
            "id": "room",
            "label": "Room",
            "tag": "calc_room",
            "enabled": True,
            "severity": "warning",
            "kind": "low",
            "threshold": 10,
            "hysteresis": 0,
        }
        assert parse_project({**station.project, "alarms": [alarm]})["alarms"] == [alarm]
    finally:
        station.journal.close()

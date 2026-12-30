"""What a PLC tag may be: writable, its decimals, its deadband and its data type."""

import pytest
from asyncua import ua

from station.core.project import parse_project
from station.opc import to_variant
from station.opc.mapping import empty_source, parse_source
from station.runtime.station import Station
from station.widgets.screens import BASE_LAYER, DEFAULT_STYLE
from tests.station.plc_tags import COMMAND, SETPOINT, TANK


def test_writable_defaults_to_false_and_legacy_mappings_load_read_only():
    legacy = {key: value for key, value in SETPOINT.items() if key != "writable"}
    assert parse_source({**empty_source(), "tags": [legacy]})["tags"][0]["writable"] is False
    assert parse_source({**empty_source(), "tags": [SETPOINT]})["tags"][0]["writable"] is True
    assert parse_source({**empty_source(), "tags": [TANK]})["tags"][0]["writable"] is False
    for invalid in (1, 0, "true", [], {}):
        with pytest.raises(ValueError, match="Invalid"):
            parse_source({**empty_source(), "tags": [{**SETPOINT, "writable": invalid}]})
    station = Station(":memory:")
    try:
        project = parse_project({**station.project, "opc": {**empty_source(), "tags": [legacy]}})
        assert project["opc"]["tags"][0]["writable"] is False
    finally:
        station.journal.close()


def test_display_decimals_are_optional_whole_numbers_on_numeric_mappings():
    assert "decimals" not in parse_source({**empty_source(), "tags": [TANK]})["tags"][0]
    assert (
        parse_source({**empty_source(), "tags": [{**TANK, "decimals": 2}]})["tags"][0]["decimals"]
        == 2
    )
    assert (
        parse_source({**empty_source(), "tags": [{**TANK, "decimals": 0.0}]})["tags"][0]["decimals"]
        == 0
    )
    for tag in (
        {**TANK, "decimals": 7},
        {**TANK, "decimals": -1},
        {**TANK, "decimals": 1.5},
        {**TANK, "decimals": None},
        {**TANK, "decimals": True},
        {**COMMAND, "decimals": 1},
    ):
        with pytest.raises(ValueError, match="Decimals"):
            parse_source({**empty_source(), "tags": [tag]})


def test_deadbands_are_optional_non_negative_amounts_within_the_range_of_numeric_mappings():
    assert "deadband" not in parse_source({**empty_source(), "tags": [TANK]})["tags"][0]
    assert (
        parse_source({**empty_source(), "tags": [{**TANK, "deadband": 0.5}]})["tags"][0]["deadband"]
        == 0.5
    )
    assert (
        parse_source({**empty_source(), "tags": [{**TANK, "deadband": 0}]})["tags"][0]["deadband"]
        == 0
    )
    span = TANK["max"] - TANK["min"]
    for tag in (
        {**TANK, "deadband": -0.1},
        {**TANK, "deadband": span + 1},
        {**TANK, "deadband": float("inf")},
        {**TANK, "deadband": None},
        {**TANK, "deadband": True},
        {**TANK, "deadband": "1"},
        {**COMMAND, "deadband": 1},
    ):
        with pytest.raises(ValueError, match="Deadband"):
            parse_source({**empty_source(), "tags": [tag]})


def test_controls_sequences_and_presets_follow_the_writable_flag():
    station = Station(":memory:")
    try:
        toggle = {
            "id": "t",
            "tag": COMMAND["id"],
            "label": "Pump",
            "kind": "toggle",
            "layer": "base",
            "x": 20,
            "y": 20,
            "w": 220,
            "h": 190,
            "style": dict(DEFAULT_STYLE),
        }
        layout = {
            "pages": [
                {
                    "id": "p",
                    "name": "Panel",
                    "width": 1280,
                    "height": 800,
                    "scaling": "fit-width",
                    "useTemplate": True,
                    "layers": [BASE_LAYER],
                    "widgets": [toggle],
                }
            ],
            "components": [],
            "template": None,
        }
        project = {
            **station.project,
            "layout": layout,
            "opc": {**empty_source(), "tags": [COMMAND]},
        }
        assert parse_project(project)["layout"] == layout
        with pytest.raises(ValueError, match="binding"):
            parse_project(
                {**project, "opc": {**empty_source(), "tags": [{**COMMAND, "writable": False}]}}
            )
        # Sequences may write PLC tags the HMI may write, never read-only ones. Presets name PLC tags under `values`.
        program = {"name": "PLC", "steps": [{"kind": "write", "tag": COMMAND["id"], "value": True}]}
        assert parse_project({**project, "program": program})["program"] == program
        read_only = [{**COMMAND, "writable": False}]
        with pytest.raises(ValueError, match="read-only"):
            parse_project(
                {
                    **project,
                    "layout": {**layout, "pages": [{**layout["pages"][0], "widgets": []}]},
                    "opc": {**empty_source(), "tags": read_only},
                    "program": program,
                }
            )
        presets = parse_project(
            {
                **project,
                "recipes": [{"name": "PLC", "target": 68, "speed": 70, COMMAND["id"]: True}],
            }
        )["recipes"]
        assert presets == [{"name": "PLC", "target": 68, "speed": 70}]
    finally:
        station.journal.close()


def test_values_are_encoded_as_the_node_data_type_without_rounding_or_clamping():
    kind = ua.VariantType
    assert to_variant(kind.Boolean, True) == ua.Variant(True, kind.Boolean)
    assert to_variant(kind.Double, 3) == ua.Variant(3.0, kind.Double)
    assert to_variant(kind.Float, 2.5) == ua.Variant(2.5, kind.Float)
    assert to_variant(kind.Int16, 7.0) == ua.Variant(7, kind.Int16)
    assert to_variant(kind.Int16, 7.0).Value.__class__ is int
    assert to_variant(kind.SByte, -128).Value == -128
    assert to_variant(kind.Byte, 255).Value == 255
    assert to_variant(kind.UInt32, 4294967295).Value == 4294967295
    assert to_variant(kind.Int64, -(2**53)).Value == -(2**53)
    for variant_type, value, reason in (
        (kind.Boolean, 1, "Boolean"),
        (kind.Double, True, "Double"),
        (kind.Float, 1e39, "Float"),
        (kind.Int16, 1.5, "whole number"),
        (kind.Byte, 256, "0 to 255"),
        (kind.Byte, -1, "0 to 255"),
        (kind.SByte, 128, "-128 to 127"),
        (kind.UInt16, 65536, "UInt16"),
        (kind.Int32, True, "Int32"),
        (kind.String, "x", "do not support"),
        (kind.Double, float("nan"), "Double"),
    ):
        with pytest.raises(ValueError, match=reason):
            to_variant(variant_type, value)

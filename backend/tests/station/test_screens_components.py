"""Components, templates, input widgets and reflow."""

from typing import Any

import pytest

from tests.station.screen_layout import (
    BASE_LAYER,
    DEFAULT_BUTTON,
    DEFAULT_SIZE,
    DEFAULT_STYLE,
    LIMITS,
    PAGE,
    PUMP,
    TAGS,
    WIDGET,
    layout,
    parse_layout,
    styled,
    with_widgets,
)

MOTOR_PARAMS = [
    {"id": "running", "name": "Running", "type": "boolean", "writable": False},
    {"id": "cmd", "name": "Run command", "type": "boolean", "writable": True},
    {"id": "speed", "name": "Speed", "type": "number", "writable": True},
]


def part(widget_id, kind, tag, x, y, w, h, **fields):
    return styled(
        {
            "id": widget_id,
            "kind": kind,
            "tag": tag,
            "label": widget_id,
            "layer": "base",
            "x": x,
            "y": y,
            "w": w,
            "h": h,
            **fields,
        }
    )


MOTOR = {
    "id": "motor",
    "name": "Motor",
    "width": 240,
    "height": 160,
    "params": MOTOR_PARAMS,
    "layers": [BASE_LAYER],
    "widgets": [
        part("state", "indicator", "$running", 0, 0, 120, 80),
        part("run", "button", "$cmd", 120, 0, 120, 80, **{**DEFAULT_BUTTON, "action": "toggle"}),
        part("setpoint", "setpoint", "$speed", 0, 80, 240, 80),
    ],
}
INSTANCE = styled(
    {
        "id": "m1",
        "kind": "component",
        "tag": "",
        "label": "Motor 1",
        "layer": "process",
        "x": 20,
        "y": 20,
        "w": 240,
        "h": 160,
        "component": "motor",
        "bindings": {"running": "pump", "cmd": "drain", "speed": "speed"},
    }
)


def with_motor(*widgets, components=(MOTOR,), **page):
    return layout({**PAGE, "widgets": [styled(w) for w in widgets], **page}, components=components)


def test_components_and_instances_round_trip():
    value = with_motor(
        INSTANCE,
        {
            **INSTANCE,
            "id": "m2",
            "x": 300,
            "bindings": {"running": "drain", "cmd": "pump", "speed": "target"},
        },
    )
    assert parse_layout(value) == value
    assert parse_layout(value)["components"][0] is not MOTOR
    assert DEFAULT_SIZE["component"] == (240, 160)


def test_layouts_saved_before_components_and_templates_load_with_defaults():
    old_page = {k: v for k, v in PAGE.items() if k != "useTemplate"}
    parsed = parse_layout({"pages": [old_page]})
    assert parsed == layout(PAGE)
    assert parsed["pages"][0]["useTemplate"] is True


@pytest.mark.parametrize(
    ("bindings", "message"),
    [
        ({"running": "pump", "cmd": "drain"}, "Bind every parameter of Motor on Overview"),
        (
            {"running": "pump", "cmd": "drain", "speed": "speed", "extra": "pump"},
            "Bind every parameter",
        ),
        (None, "Bind every parameter"),
        ([], "Bind every parameter"),
        (
            {"running": "missing", "cmd": "drain", "speed": "speed"},
            "Parameter Running of Motor on Overview needs a",
        ),
        ({"running": "level", "cmd": "drain", "speed": "speed"}, "Parameter Running"),
        ({"running": "pump", "cmd": "drain", "speed": "level"}, "Parameter Speed"),
        ({"running": "pump", "cmd": "drain", "speed": 3}, "Parameter Speed"),
        ({"running": "pump", "cmd": "drain", "speed": "$speed"}, "Parameter Speed"),
    ],
)
def test_instance_bindings_cover_every_parameter_with_a_compatible_tag(bindings, message):
    with pytest.raises(ValueError, match=message):
        parse_layout(with_motor({**INSTANCE, "bindings": bindings}))


def test_writable_parameters_need_writable_tags_and_read_only_ones_take_any():
    read_only = {**PUMP, "id": "ua_run", "node": "ns=1;s=Run", "writable": False}
    blocked = with_motor({**INSTANCE, "bindings": {**INSTANCE["bindings"], "cmd": "ua_run"}})
    with pytest.raises(ValueError, match="Parameter Run command"):
        parse_layout(blocked, [*TAGS, read_only])
    assert parse_layout(blocked, [*TAGS, {**read_only, "writable": True}]) == blocked
    shown = with_motor({**INSTANCE, "bindings": {**INSTANCE["bindings"], "running": "ua_run"}})
    assert parse_layout(shown, [*TAGS, read_only]) == shown


@pytest.mark.parametrize(
    ("changes", "message"),
    [
        ({"component": "missing"}, "A component widget on Overview needs a known component"),
        ({"component": None}, "known component"),
        ({"tag": "pump"}, "A component widget on Overview has no tag"),
        ({"extra": 1}, "fields"),
    ],
)
def test_instances_need_a_known_component_and_no_tag(changes, message):
    with pytest.raises(ValueError, match=message):
        parse_layout(with_motor({**INSTANCE, **changes}))


@pytest.mark.parametrize(
    ("widget", "message"),
    [
        (part("state", "setpoint", "$running", 0, 0, 120, 80), "binding on Motor"),
        (part("state", "indicator", "$unknown", 0, 0, 120, 80), "binding on Motor"),
        (part("state", "toggle", "$running", 0, 0, 120, 80), "binding on Motor"),
        (
            part("state", "indicator", "$running", 1200, 0, 120, 80),
            "Widgets on Motor must stay within 1000 px of the 240×160 screen",
        ),
    ],
)
def test_component_widgets_bind_to_parameters_of_the_right_type_and_fit_the_box(widget, message):
    with pytest.raises(ValueError, match=message):
        parse_layout(with_motor(components=[{**MOTOR, "widgets": [widget]}]))


def test_component_widgets_may_still_use_concrete_tags_and_parameter_layers():
    concrete = {
        **MOTOR,
        "layers": [{**BASE_LAYER, "tag": "$running"}],
        "widgets": [*MOTOR["widgets"], part("level", "reading", "level", 0, 0, 100, 40)],
    }
    value = with_motor(INSTANCE, components=[concrete])
    assert parse_layout(value) == value


def nested(component_id, inner, **bindings):
    return part(f"use-{inner}", "component", "", 0, 0, 100, 100, component=inner, bindings=bindings)


def test_components_nest_by_passing_their_own_parameters_through():
    skid = {
        "id": "skid",
        "name": "Skid",
        "width": 400,
        "height": 300,
        "params": MOTOR_PARAMS,
        "layers": [BASE_LAYER],
        "widgets": [nested("skid", "motor", running="$running", cmd="$cmd", speed="$speed")],
    }
    value = with_motor(components=[skid, MOTOR])
    assert parse_layout(value) == value
    wrong = {
        **skid,
        "widgets": [nested("skid", "motor", running="$running", cmd="$running", speed="$speed")],
    }
    with pytest.raises(ValueError, match="Parameter Run command of Motor on Skid"):
        parse_layout(with_motor(components=[wrong, MOTOR]))


def test_components_cannot_contain_themselves_directly_or_indirectly():
    selfish = {
        **MOTOR,
        "widgets": [nested("motor", "motor", running="$running", cmd="$cmd", speed="$speed")],
    }
    with pytest.raises(ValueError, match="Component Motor cannot contain itself"):
        parse_layout(with_motor(components=[selfish]))
    a = {**MOTOR, "id": "a", "name": "A", "params": [], "widgets": [nested("a", "b")]}
    b = {**MOTOR, "id": "b", "name": "B", "params": [], "widgets": [nested("b", "a")]}
    with pytest.raises(ValueError, match="cannot contain itself"):
        parse_layout(with_motor(components=[a, b]))


def test_component_count_names_params_and_size_are_bounded():
    many = [{**MOTOR, "id": f"c{i}", "name": f"C{i}"} for i in range(LIMITS["components"])]
    assert parse_layout(with_motor(components=many))["components"] == many
    with pytest.raises(ValueError, match=f"Use up to {LIMITS['components']} components"):
        parse_layout(with_motor(components=[*many, {**MOTOR, "id": "extra", "name": "Extra"}]))
    with pytest.raises(ValueError, match="Give each component a different name"):
        parse_layout(with_motor(components=[MOTOR, {**MOTOR, "id": "other", "name": " MOTOR "}]))
    with pytest.raises(ValueError, match="ID"):
        parse_layout(with_motor(components=[MOTOR, {**MOTOR, "name": "Other"}]))
    params = [
        {"id": f"p{i}", "name": f"P{i}", "type": "number", "writable": False}
        for i in range(LIMITS["params"])
    ]
    roomy = {**MOTOR, "params": params, "widgets": []}
    assert parse_layout(with_motor(components=[roomy]))["components"] == [roomy]
    extra_param = {"id": "x", "name": "X", "type": "number", "writable": False}
    with pytest.raises(ValueError, match=f"Use up to {LIMITS['params']} parameters per component"):
        parse_layout(with_motor(components=[{**roomy, "params": [*params, extra_param]}]))
    for size in ({"width": 19}, {"height": 8001}, {"width": 240.5}, {"height": "160"}):
        with pytest.raises(ValueError, match="Component size must be"):
            parse_layout(with_motor(components=[{**MOTOR, **size}]))
    with pytest.raises(ValueError, match="components"):
        parse_layout({**with_motor(), "components": None})


@pytest.mark.parametrize(
    ("param", "message"),
    [
        ({"type": "string"}, "Parameter type must be number or boolean"),
        ({"writable": "yes"}, "Parameter writable must be true or false"),
        ({"name": " "}, "Parameter name"),
        ({"id": "two words"}, "ID"),
        ({"extra": 1}, "fields"),
    ],
)
def test_parameters_are_validated(param, message):
    with pytest.raises(ValueError, match=message):
        parse_layout(
            with_motor(
                components=[{**MOTOR, "params": [{**MOTOR_PARAMS[0], **param}], "widgets": []}]
            )
        )


HEADER = part("header", "rect", "", 0, 0, 1024, 60)
TEMPLATE = {
    "width": 1024,
    "height": 768,
    "layers": [BASE_LAYER],
    "widgets": [
        HEADER,
        part("home", "nav", "", 880, 10, 120, 40, target="overview", mode="page"),
        part("pump-lamp", "led", "pump", 20, 700, 60, 60),
    ],
}


def test_template_round_trips_and_must_fit_every_page_that_uses_it():
    value = layout(PAGE, template=TEMPLATE)
    assert parse_layout(value) == value
    tall = layout({**PAGE, "height": 1600}, template={**TEMPLATE, "width": 1280})
    assert parse_layout(tall) == tall
    small = layout({**PAGE, "width": 1000, "widgets": []}, template=TEMPLATE)
    with pytest.raises(
        ValueError, match="Overview is smaller than the 1024×768 template; turn its template off"
    ):
        parse_layout(small)
    off = layout({**PAGE, "width": 1000, "useTemplate": False, "widgets": []}, template=TEMPLATE)
    assert parse_layout(off) == off


@pytest.mark.parametrize(
    ("template", "message"),
    [
        ({**TEMPLATE, "width": 319}, "Template width must be 320–3840 pixels"),
        ({**TEMPLATE, "height": 8001}, "Template height must be 240–8000 pixels"),
        (
            {**TEMPLATE, "widgets": [part("lamp", "led", "level", 0, 0, 60, 60)]},
            "binding on Template",
        ),
        (
            {**TEMPLATE, "widgets": [part("wide", "rect", "", 0, 0, 2025, 60)]},
            "Widgets on Template must stay",
        ),
        ({**TEMPLATE, "layers": []}, "layers per template"),
        ({**TEMPLATE, "extra": 1}, "fields"),
        ([], "fields"),
    ],
)
def test_template_size_bindings_and_shape_are_validated(template, message):
    with pytest.raises(ValueError, match=message):
        parse_layout(layout(PAGE, template=template))


@pytest.mark.parametrize("use_template", [None, 1, "true"])
def test_page_template_switch_is_a_boolean(use_template):
    with pytest.raises(ValueError, match="Page template switch must be true or false"):
        parse_layout(layout({**PAGE, "useTemplate": use_template}))


def test_template_may_hold_component_instances():
    template = {**TEMPLATE, "widgets": [{**INSTANCE, "layer": "base"}]}
    value = layout(PAGE, components=[MOTOR], template=template)
    assert parse_layout(value) == value


NOTE = {
    "id": "note",
    "kind": "label",
    "tag": "",
    "label": "Pump skid",
    "layer": "process",
    "x": 20,
    "y": 20,
    "w": 200,
    "h": 40,
}
SPEEDS = [{"value": 20, "label": "Slow"}, {"value": 70, "label": "Normal"}]
INPUTS = [
    {**NOTE, "id": "pick", "kind": "dropdown", "tag": "speed", "options": SPEEDS},
    {
        **NOTE,
        "id": "segs",
        "kind": "segmented",
        "tag": "pump",
        "y": 80,
        "options": [{"value": 0, "label": "Off"}, {"value": 1, "label": "On"}],
    },
    {**NOTE, "id": "step", "kind": "stepper", "tag": "target", "y": 140, "step": 0.5},
    {**NOTE, "id": "text", "kind": "textinput", "tag": "speed", "y": 200},
    {**NOTE, "id": "recipe", "kind": "recipe", "tag": "", "y": 260, "confirm": True},
]


def test_input_widgets_and_the_preset_picker_round_trip():
    assert LIMITS["options"] == 16 and DEFAULT_SIZE["recipe"] == (260, 30)
    assert parse_layout(with_widgets(*INPUTS)) == with_widgets(*INPUTS)
    trimmed = {**INPUTS[0], "options": [{"value": 20, "label": "  Slow "}]}
    assert parse_layout(with_widgets(trimmed))["pages"][0]["widgets"][0]["options"] == [
        {"value": 20, "label": "Slow"}
    ]
    full = {
        **INPUTS[0],
        "options": [{"value": n, "label": f"S{n}"} for n in range(LIMITS["options"])],
    }
    assert parse_layout(with_widgets(full)) == with_widgets(full)
    assert parse_layout(with_widgets({**INPUTS[0], "options": []})) == with_widgets(
        {**INPUTS[0], "options": []}
    )


@pytest.mark.parametrize(
    ("widget", "message"),
    [
        ({**INPUTS[0], "tag": "level"}, "binding"),
        ({**INPUTS[0], "tag": ""}, "binding"),
        ({**INPUTS[2], "tag": "pump"}, "binding"),
        ({**INPUTS[2], "tag": "flow"}, "binding"),
        ({**INPUTS[3], "tag": "drain"}, "binding"),
        ({**INPUTS[3], "tag": "temperature"}, "binding"),
        ({**INPUTS[0], "options": None}, "options"),
        ({**INPUTS[0], "options": [{"value": n, "label": "x"} for n in range(17)]}, "options"),
        ({**INPUTS[0], "options": [*SPEEDS, {"value": 20, "label": "Again"}]}, "different finite"),
        ({**INPUTS[0], "options": [{"value": True, "label": "On"}]}, "different finite"),
        ({**INPUTS[0], "options": [{"value": "20", "label": "Slow"}]}, "different finite"),
        ({**INPUTS[0], "options": [{"value": 20, "label": ""}]}, "Option label"),
        ({**INPUTS[0], "options": [{"value": 20}]}, "fields"),
        ({**INPUTS[1], "options": [{"value": 2, "label": "Two"}]}, "0 and 1"),
        ({**INPUTS[2], "step": 0}, "positive"),
        ({**INPUTS[2], "step": -1}, "positive"),
        ({**INPUTS[2], "step": "1"}, "positive"),
        ({k: v for k, v in INPUTS[2].items() if k != "step"}, "fields"),
        ({**INPUTS[3], "step": 1}, "fields"),
        ({**INPUTS[4], "tag": "speed"}, "preset picker .* has no tag"),
        ({**INPUTS[4], "confirm": 1}, "confirm"),
        ({k: v for k, v in INPUTS[4].items() if k != "confirm"}, "fields"),
    ],
)
def test_input_widgets_reject_bad_bindings_and_fields(widget, message):
    with pytest.raises(ValueError, match=message):
        parse_layout(with_widgets(widget))


def test_input_widgets_need_writable_tags():
    speed = next(tag for tag in TAGS if tag["id"] == "speed")
    read_only = {**speed, "id": "ua_speed", "node": "ns=1;s=Speed", "writable": False}
    for widget in (INPUTS[0], INPUTS[2], INPUTS[3]):
        bound = with_widgets({**widget, "tag": "ua_speed"})
        with pytest.raises(ValueError, match="binding"):
            parse_layout(bound, [*TAGS, read_only])
        assert parse_layout(bound, [*TAGS, {**read_only, "writable": True}]) == bound


def test_reflow_pages_and_widget_reflow_options_round_trip_and_old_styles_parse_unchanged():
    def style_of(style: dict[str, Any]) -> dict[str, Any]:
        return parse_layout(with_widgets({**WIDGET, "style": style}))["pages"][0]["widgets"][0][
            "style"
        ]

    reflowing = layout({**PAGE, "scaling": "reflow"})
    assert parse_layout(reflowing) == reflowing
    with pytest.raises(ValueError, match=r"^Page scaling must be fit-width, fit, fixed, reflow$"):
        parse_layout(layout({**PAGE, "scaling": "stack"}))
    value = with_widgets(
        {**WIDGET, "style": {**DEFAULT_STYLE, "hideOn": ["tablet", "phone"], "span": "full"}}
    )
    assert parse_layout(value) == value
    reordered = style_of({**DEFAULT_STYLE, "hideOn": ["phone", "tablet"]})
    assert reordered == {**DEFAULT_STYLE, "hideOn": ["tablet", "phone"]}
    assert style_of({**DEFAULT_STYLE, "hideOn": [], "span": "auto"}) == DEFAULT_STYLE
    assert style_of(dict(DEFAULT_STYLE)) == DEFAULT_STYLE
    for hide_on in (["phone", "phone"], ["desktop"], "phone", None, [1]):
        with pytest.raises(
            ValueError, match=r"^Hide on must list tablet, phone at most once each$"
        ):
            style_of({**DEFAULT_STYLE, "hideOn": hide_on})
    for span in ("", "half", None, 2):
        with pytest.raises(ValueError, match=r"^Reflow width must be auto, full$"):
            style_of({**DEFAULT_STYLE, "span": span})

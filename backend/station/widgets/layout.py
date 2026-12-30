"""Parse a full screen layout."""

from typing import Any

from station.core.tags import TAGS
from station.core.translations import parse_translations
from station.core.wire import InputError
from station.widgets.check import exact_keys, label_text, pick, unique_id, whole
from station.widgets.legacy import upgrade_page, with_defaults
from station.widgets.rules import param_tag
from station.widgets.schema import (
    DEFAULT_THEME,
    LIMITS,
    MAX_RADIUS,
    PARAM_TYPES,
    PROJECT_FONTS,
    SCALINGS,
    VALUE_FONTS,
)
from station.widgets.style import color
from station.widgets.widget import body


def screen_size(raw: dict[str, Any], subject: str) -> tuple[int, int]:
    sw, sh = LIMITS["screenWidth"], LIMITS["screenHeight"]
    width = whole(
        raw["width"],
        sw["min"],
        sw["max"],
        f"{subject} width must be {sw['min']}–{sw['max']} pixels",
    )
    height = whole(
        raw["height"],
        sh["min"],
        sh["max"],
        f"{subject} height must be {sh['min']}–{sh['max']} pixels",
    )
    return width, height


def parse_page(
    raw: Any,
    *,
    catalog: list[dict[str, Any]],
    heads: dict[str, dict[str, Any]],
    template: dict[str, Any] | None,
    page_ids: set[str],
    names: set[str],
) -> dict[str, Any]:
    page = exact_keys(
        raw, ["id", "name", "width", "height", "scaling", "useTemplate", "layers", "widgets"]
    )
    page_id = unique_id(page["id"], page_ids)
    name = label_text(page["name"], "Page name", LIMITS["name"])
    if name.lower() in names:
        raise InputError("Give each page a different name")
    names.add(name.lower())
    width, height = screen_size(page, "Screen")
    scaling = page["scaling"]
    if not isinstance(scaling, str) or scaling not in SCALINGS:
        raise InputError(f"Page scaling must be {', '.join(SCALINGS)}")
    use_template = page["useTemplate"]
    if not isinstance(use_template, bool):
        raise InputError("Page template switch must be true or false")
    if template and use_template and (template["width"] > width or template["height"] > height):
        raise InputError(
            f"{name} is smaller than the {template['width']}×{template['height']} template; "
            "turn its template off or shrink the template"
        )
    surface = {"name": name, "width": width, "height": height, "noun": "page"}
    return {
        "id": page_id,
        "name": name,
        "width": width,
        "height": height,
        "scaling": scaling,
        "useTemplate": use_template,
        **body(page, surface, catalog, heads),
    }


def parse_params(value: Any) -> list[dict[str, Any]]:
    if not isinstance(value, list) or len(value) > LIMITS["params"]:
        raise InputError(f"Use up to {LIMITS['params']} parameters per component")
    ids: set[str] = set()
    params = []
    for raw in value:
        param = exact_keys(raw, ["id", "name", "type", "writable"])
        param_id = unique_id(param["id"], ids)
        name = label_text(param["name"], "Parameter name", LIMITS["label"])
        if not isinstance(param["type"], str) or param["type"] not in PARAM_TYPES:
            raise InputError("Parameter type must be number or boolean")
        if not isinstance(param["writable"], bool):
            raise InputError("Parameter writable must be true or false")
        params.append(
            {"id": param_id, "name": name, "type": param["type"], "writable": param["writable"]}
        )
    return params


# Every instance must bottom out in plain widgets, so no component may reach itself through nested instances.
def check_recursion(components: list[dict[str, Any]]) -> None:
    by_id = {c["id"]: c for c in components}
    state: dict[str, str] = {}

    def visit(component: dict[str, Any]) -> None:
        if state.get(component["id"]) == "done":
            return
        if state.get(component["id"]) == "open":
            raise InputError(f"Component {component['name']} cannot contain itself")
        state[component["id"]] = "open"
        for widget in component["widgets"]:
            if widget["kind"] == "component":
                visit(by_id[widget["component"]])
        state[component["id"]] = "done"

    for component in components:
        visit(component)


# Heads come first so an instance may use a component defined later in the list.
def parse_components(value: Any, catalog: list[dict[str, Any]]) -> list[dict[str, Any]]:
    if not isinstance(value, list) or len(value) > LIMITS["components"]:
        raise InputError(f"Use up to {LIMITS['components']} components")
    ids: set[str] = set()
    names: set[str] = set()
    drafts = []
    for raw in value:
        component = exact_keys(
            raw, ["id", "name", "width", "height", "params", "layers", "widgets"]
        )
        component_id = unique_id(component["id"], ids)
        name = label_text(component["name"], "Component name", LIMITS["name"])
        if name.lower() in names:
            raise InputError("Give each component a different name")
        names.add(name.lower())
        drafts.append(
            {
                "raw": component,
                "id": component_id,
                "name": name,
                "params": parse_params(component["params"]),
            }
        )
    heads = {d["id"]: d for d in drafts}
    min_size, sw, sh = LIMITS["minSize"], LIMITS["screenWidth"], LIMITS["screenHeight"]
    size = f"Component size must be {min_size}–{sw['max']} × {min_size}–{sh['max']} pixels"
    components = []
    for draft in drafts:
        raw, name, params = draft["raw"], draft["name"], draft["params"]
        width = whole(raw["width"], min_size, sw["max"], size)
        height = whole(raw["height"], min_size, sh["max"], size)
        scope = [*catalog, *(param_tag(p) for p in params)]
        surface = {"name": name, "width": width, "height": height, "noun": "component"}
        components.append(
            {
                "id": draft["id"],
                "name": name,
                "width": width,
                "height": height,
                "params": params,
                **body(raw, surface, scope, heads),
            }
        )
    check_recursion(components)
    return components


def parse_template(
    value: Any, catalog: list[dict[str, Any]], heads: dict[str, dict[str, Any]]
) -> dict[str, Any] | None:
    if value is None:
        return None
    template = exact_keys(value, ["width", "height", "layers", "widgets"])
    width, height = screen_size(template, "Template")
    surface = {"name": "Template", "width": width, "height": height, "noun": "template"}
    return {"width": width, "height": height, **body(template, surface, catalog, heads)}


def parse_theme(value: Any) -> dict[str, Any]:
    theme = exact_keys(value, list(DEFAULT_THEME))
    colors = [theme[key] for key in ("accent", "background", "surface", "text")]
    if not all(color(c) for c in colors):
        raise InputError("Theme colors must be empty or #rrggbb")
    radius = whole(
        theme["radius"], 0, MAX_RADIUS, f"Theme corner radius must be 0–{MAX_RADIUS} pixels"
    )
    return {
        "accent": colors[0],
        "background": colors[1],
        "surface": colors[2],
        "text": colors[3],
        "radius": radius,
    }


# Layouts saved before components and templates existed have none.
def parse_layout(value: Any, catalog: list[dict[str, Any]] = TAGS) -> dict[str, Any]:
    # Layouts saved before the project fonts and theme existed use Inter and the default theme, left out on save.
    defaults = {
        "components": [],
        "template": None,
        "font": "inter",
        "valueFont": "theme",
        "theme": DEFAULT_THEME,
        "translations": None,
    }
    layout = exact_keys(
        {**defaults, **value} if isinstance(value, dict) else value,
        ["pages", "components", "template", "font", "valueFont", "theme", "translations"],
    )
    font = pick(PROJECT_FONTS, layout["font"], "Project font")
    value_font = pick(VALUE_FONTS, layout["valueFont"], "Number font")
    theme = parse_theme(layout["theme"])
    translations = parse_translations(layout["translations"])
    pages = layout["pages"]
    if not isinstance(pages, list) or not pages or len(pages) > LIMITS["pages"]:
        raise InputError(f"Use 1–{LIMITS['pages']} pages")
    components = parse_components(layout["components"], catalog)
    heads = {c["id"]: c for c in components}
    template = parse_template(layout["template"], catalog, heads)
    page_ids: set[str] = set()
    names: set[str] = set()
    parsed = [
        parse_page(
            with_defaults(upgrade_page(raw)),
            catalog=catalog,
            heads=heads,
            template=template,
            page_ids=page_ids,
            names=names,
        )
        for raw in pages
    ]
    return {
        "pages": parsed,
        "components": components,
        "template": template,
        **({} if font == "inter" else {"font": font}),
        **({} if value_font == "theme" else {"valueFont": value_font}),
        **({} if theme == DEFAULT_THEME else {"theme": theme}),
        **({"translations": translations} if translations else {}),
    }

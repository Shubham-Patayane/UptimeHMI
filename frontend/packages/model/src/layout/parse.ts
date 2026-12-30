import { parseTranslations } from "../translations.ts";
import { tags, type Tag } from "../tags.ts";
import { paramTag } from "../model.ts";
import type { Component, Layout, Page, Param, ScreenTheme, Template } from "../widgetTypes.ts";
import {
  defaultTheme,
  limits,
  maxRadius,
  paramTypes,
  projectFonts,
  scalings,
  valueFonts,
} from "../layoutSchema.ts";
import { fields, isRecord, pick, text, uniqueId, whole } from "./check.ts";
import { upgradePage, withDefaults } from "./legacy.ts";
import { parseBody, type ComponentHead } from "./body.ts";
import { hexColor } from "./parts.ts";

export function screenSize(raw: Record<string, unknown>, subject: string) {
  const { screenWidth, screenHeight } = limits;
  const width = whole(
    raw.width,
    screenWidth.min,
    screenWidth.max,
    `${subject} width must be ${screenWidth.min}–${screenWidth.max} pixels`,
  );
  const height = whole(
    raw.height,
    screenHeight.min,
    screenHeight.max,
    `${subject} height must be ${screenHeight.min}–${screenHeight.max} pixels`,
  );
  return { width, height };
}

export type PageParse = {
  raw: unknown;
  catalog: Tag[];
  heads: ReadonlyMap<string, ComponentHead>;
  template: Template | null;
  pageIds: Set<string>;
  names: Set<string>;
};

export function parsePage({ raw, catalog, heads, template, pageIds, names }: PageParse): Page {
  const page = fields(raw, [
    "id",
    "name",
    "width",
    "height",
    "scaling",
    "useTemplate",
    "layers",
    "widgets",
  ]);
  const id = uniqueId(page.id, pageIds);
  const name = text(page.name, "Page name", limits.name);
  if (names.has(name.toLowerCase())) {
    throw new Error("Give each page a different name");
  }
  names.add(name.toLowerCase());
  const { width, height } = screenSize(page, "Screen");
  const scaling = scalings.find((s) => s === page.scaling);
  if (!scaling) {
    throw new Error(`Page scaling must be ${scalings.join(", ")}`);
  }
  const { useTemplate } = page;
  if (typeof useTemplate !== "boolean")
    throw new Error("Page template switch must be true or false");
  if (template && useTemplate && (template.width > width || template.height > height)) {
    throw new Error(
      `${name} is smaller than the ${template.width}×${template.height} template; ` +
        "turn its template off or shrink the template",
    );
  }
  const body = parseBody(page, { name, width, height, noun: "page" }, catalog, heads);
  return { id, name, width, height, scaling, useTemplate, ...body };
}

export function parseParams(value: unknown): Param[] {
  if (!Array.isArray(value) || value.length > limits.params) {
    throw new Error(`Use up to ${limits.params} parameters per component`);
  }
  const ids = new Set<string>();
  return Array.from(value, (raw): Param => {
    const param = fields(raw, ["id", "name", "type", "writable"]);
    const id = uniqueId(param.id, ids);
    const name = text(param.name, "Parameter name", limits.label);
    const type = paramTypes.find((t) => t === param.type);
    if (!type) {
      throw new Error("Parameter type must be number or boolean");
    }
    if (typeof param.writable !== "boolean")
      throw new Error("Parameter writable must be true or false");
    return { id, name, type, writable: param.writable };
  });
}

// Every instance must bottom out in plain widgets, so no component may reach itself through nested instances.
export function checkRecursion(components: Component[]) {
  const state = new Map<string, "open" | "done">();
  const visit = (component: Component) => {
    if (state.get(component.id) === "done") return;
    if (state.get(component.id) === "open") {
      throw new Error(`Component ${component.name} cannot contain itself`);
    }
    state.set(component.id, "open");
    for (const widget of component.widgets) {
      if (widget.kind === "component") visit(components.find((c) => c.id === widget.component)!);
    }
    state.set(component.id, "done");
  };
  components.forEach(visit);
}

// Heads come first so an instance may use a component defined later in the list.
export function parseComponents(value: unknown, catalog: Tag[]): Component[] {
  if (!Array.isArray(value) || value.length > limits.components) {
    throw new Error(`Use up to ${limits.components} components`);
  }
  const ids = new Set<string>();
  const names = new Set<string>();
  const drafts = Array.from(value, (raw) => {
    const component = fields(raw, ["id", "name", "width", "height", "params", "layers", "widgets"]);
    const id = uniqueId(component.id, ids);
    const name = text(component.name, "Component name", limits.name);
    if (names.has(name.toLowerCase())) {
      throw new Error("Give each component a different name");
    }
    names.add(name.toLowerCase());
    return { raw: component, id, name, params: parseParams(component.params) };
  });
  const heads = new Map(drafts.map((d) => [d.id, d]));
  const { minSize, screenWidth, screenHeight } = limits;
  const size = `Component size must be ${minSize}–${screenWidth.max} × ${minSize}–${screenHeight.max} pixels`;
  const components = drafts.map(({ raw, id, name, params }): Component => {
    const width = whole(raw.width, minSize, screenWidth.max, size);
    const height = whole(raw.height, minSize, screenHeight.max, size);
    const scope = [...catalog, ...params.map(paramTag)];
    const body = parseBody(raw, { name, width, height, noun: "component" }, scope, heads);
    return { id, name, width, height, params, ...body };
  });
  checkRecursion(components);
  return components;
}

export function parseTemplate(
  value: unknown,
  catalog: Tag[],
  heads: ReadonlyMap<string, ComponentHead>,
): Template | null {
  if (value === null) return null;
  const template = fields(value, ["width", "height", "layers", "widgets"]);
  const { width, height } = screenSize(template, "Template");
  return {
    width,
    height,
    ...parseBody(template, { name: "Template", width, height, noun: "template" }, catalog, heads),
  };
}

export function parseTheme(value: unknown): ScreenTheme {
  const theme = fields(value, Object.keys(defaultTheme));
  const { accent, background, surface, text: color } = theme;
  if (
    ![accent, background, surface, color].every(
      (c) => typeof c === "string" && (c === "" || hexColor.test(c)),
    )
  ) {
    throw new Error("Theme colors must be empty or #rrggbb");
  }
  const radius = whole(
    theme.radius,
    0,
    maxRadius,
    `Theme corner radius must be 0–${maxRadius} pixels`,
  );
  return {
    accent: String(accent),
    background: String(background),
    surface: String(surface),
    text: String(color),
    radius,
  };
}

// Layouts saved before components, templates, the project fonts and theme existed have none and use Inter.
export function parseLayout(input: unknown, catalog: Tag[] = tags): Layout {
  const layout = fields(
    isRecord(input)
      ? {
          components: [],
          template: null,
          font: "inter",
          valueFont: "theme",
          theme: defaultTheme,
          translations: null,
          ...input,
        }
      : input,
    ["pages", "components", "template", "font", "valueFont", "theme", "translations"],
  );
  const font = pick(projectFonts, layout.font, "Project font");
  const valueFont = pick(valueFonts, layout.valueFont, "Number font");
  const theme = parseTheme(layout.theme);
  const translations = parseTranslations(layout.translations);
  const plain = (Object.keys(defaultTheme) as Array<keyof ScreenTheme>).every(
    (key) => theme[key] === defaultTheme[key],
  );
  const { pages } = layout;
  if (!Array.isArray(pages) || !pages.length || pages.length > limits.pages) {
    throw new Error(`Use 1–${limits.pages} pages`);
  }
  const components = parseComponents(layout.components, catalog);
  const heads = new Map(components.map((c) => [c.id, c]));
  const template = parseTemplate(layout.template, catalog, heads);
  const pageIds = new Set<string>();
  const names = new Set<string>();
  return {
    pages: Array.from(pages, (raw) =>
      parsePage({
        raw: withDefaults(upgradePage(raw)),
        catalog,
        heads,
        template,
        pageIds,
        names,
      }),
    ),
    components,
    template,
    ...(font === "inter" ? {} : { font }),
    ...(valueFont === "theme" ? {} : { valueFont }),
    ...(plain ? {} : { theme }),
    ...(translations ? { translations } : {}),
  };
}

import { sanitizeSvg, svgIdPattern, svgRoot } from "../svg.ts";
import type { Tag } from "../tags.ts";
import { acceptsTag } from "../model.ts";
import type {
  ChartBar,
  ChoiceOption,
  CustomProp,
  DiagramItem,
  DiagramPipe,
  PipePoint,
  SvgBinding,
} from "../widgetTypes.ts";
import { diagramTypes, imageFits, limits, pluginPattern, svgProps } from "../layoutSchema.ts";
import { coordinate, fields, isRecord, text, uniqueId, whole } from "./check.ts";

function printableAscii(value: string) {
  for (const character of value) {
    if (character < "!" || character > "~") {
      return false;
    }
  }
  return true;
}

function isImageUrl(value: string) {
  if (!printableAscii(value)) {
    return false;
  }
  if (value.startsWith("https://")) {
    return value.length > 8;
  }
  if (value.startsWith("http://")) {
    return value.length > 7;
  }
  return value.startsWith("/") && !value.startsWith("//");
}

// A diagram has no single tag: each item and pipe carries its own, checked against the catalog.
export function diagram(
  value: Record<string, unknown>,
  catalog: Tag[],
): { items: DiagramItem[]; pipes: DiagramPipe[] } {
  const { items, pipes } = value;
  if (!Array.isArray(items) || items.length > limits.diagramItems) {
    throw new Error(`Use up to ${limits.diagramItems} diagram items`);
  }
  if (!Array.isArray(pipes) || pipes.length > limits.diagramPipes) {
    throw new Error(`Use up to ${limits.diagramPipes} diagram pipes`);
  }
  const itemIds = new Set<string>();
  const parsedItems = items.map((raw): DiagramItem => {
    const item = fields(raw, ["id", "type", "tag", "x", "y"]);
    const type = diagramTypes.find((entry) => entry === item.type);
    const tag = catalog.find((entry) => entry.id === item.tag);
    if (!type || !tag || !acceptsTag(type, tag)) {
      throw new Error("Invalid diagram item binding");
    }
    return {
      id: uniqueId(item.id, itemIds),
      type,
      tag: tag.id,
      x: coordinate(item.x),
      y: coordinate(item.y),
    };
  });
  const pipeIds = new Set<string>();
  const parsedPipes = pipes.map((raw): DiagramPipe => {
    const pipe = fields(raw, ["id", "from", "to", "tag"]);
    const tag = catalog.find((entry) => entry.id === pipe.tag);
    const ends = [pipe.from, pipe.to];
    if (
      !tag ||
      pipe.from === pipe.to ||
      !ends.every((end) => parsedItems.some((item) => item.id === end))
    ) {
      throw new Error("Invalid diagram pipe");
    }
    return {
      id: uniqueId(pipe.id, pipeIds),
      from: String(pipe.from),
      to: String(pipe.to),
      tag: tag.id,
    };
  });
  return { items: parsedItems, pipes: parsedPipes };
}

export function parsePipe(widget: Record<string, unknown>, width: number, height: number) {
  const { points, stroke, color, reverse } = widget;
  if (!Array.isArray(points) || points.length < 2 || points.length > limits.pipePoints) {
    throw new Error(`Pipe needs 2–${limits.pipePoints} points`);
  }
  const parsed: PipePoint[] = points.map((point) => {
    if (!Array.isArray(point) || point.length !== 2) {
      throw new Error("Pipe point must be [x, y]");
    }
    return [
      whole(point[0], 0, width, "Pipe points must fit inside the pipe box"),
      whole(point[1], 0, height, "Pipe points must fit inside the pipe box"),
    ];
  });
  const strokeWidth = whole(stroke, 2, 24, "Pipe width must be 2–24 pixels");
  if (typeof color !== "string" || (color !== "" && !hexColor.test(color))) {
    throw new Error("Pipe color must be empty or #rrggbb");
  }
  if (typeof reverse !== "boolean") {
    throw new Error("Pipe reverse must be true or false");
  }
  // Saved only when on, so pipes from before arrows existed stay unchanged.
  if (widget.arrows !== undefined && typeof widget.arrows !== "boolean") {
    throw new Error("Pipe arrows must be true or false");
  }
  return {
    points: parsed,
    stroke: strokeWidth,
    color,
    reverse,
    ...(widget.arrows ? { arrows: true as const } : {}),
  };
}

// Uploads embed as base64 data URLs; links are absolute http(s) or same-origin paths, never protocol-relative.
export const imageData = /^data:image\/[a-zA-Z0-9.+-]+;base64,[A-Za-z0-9+/]*={0,2}$/;

export function parseImage(widget: Record<string, unknown>) {
  const { src, fit } = widget;
  const message =
    `Image source must be empty, an image data URL up to ${limits.imageData} characters ` +
    `or an http(s) or / URL up to ${limits.imageUrl} characters`;
  if (typeof src !== "string") {
    throw new Error(message);
  }
  if (src !== "") {
    const dataOk = src.length <= limits.imageData && imageData.test(src);
    const urlOk = src.length <= limits.imageUrl && isImageUrl(src);
    if (!dataOk && !urlOk) {
      throw new Error(message);
    }
  }
  const mode = imageFits.find((entry) => entry === fit);
  if (!mode) {
    throw new Error(`Image fit must be ${imageFits.join(", ")}`);
  }
  return { src, fit: mode };
}

export function parseColumns(value: unknown, catalog: Tag[]): string[] {
  if (!Array.isArray(value) || value.length > limits.tableColumns) {
    throw new Error(`Table columns must be up to ${limits.tableColumns} different known tags`);
  }
  const seen = new Set<string>();
  for (const id of value) {
    if (typeof id !== "string" || !catalog.some((tag) => tag.id === id) || seen.has(id)) {
      throw new Error(`Table columns must be up to ${limits.tableColumns} different known tags`);
    }
    seen.add(id);
  }
  return value.slice();
}

export const hexColor = /^#[0-9a-fA-F]{6}$/;
export const htmlSpace = /^[ \t\n\r\f]+|[ \t\n\r\f]+$/g;

export function parseBarChart(
  widget: Record<string, unknown>,
  catalog: Tag[],
): { bars: ChartBar[]; max: number } {
  const { bars, max } = widget;
  if (!Array.isArray(bars) || bars.length > limits.chartBars) {
    throw new Error(`Use up to ${limits.chartBars} chart bars`);
  }
  const parsed = Array.from(bars, (raw): ChartBar => {
    const bar = fields(raw, ["tag", "label", "color"]);
    const tag = catalog.find((entry) => entry.id === bar.tag);
    if (!tag || tag.type !== "number") {
      throw new Error("Each chart bar needs a known numeric tag");
    }
    const { label, color } = bar;
    if (typeof label !== "string" || label.length > limits.label || /\p{Cc}/u.test(label)) {
      throw new Error(`Chart bar labels must be up to ${limits.label} printable characters`);
    }
    if (typeof color !== "string" || (color !== "" && !hexColor.test(color))) {
      throw new Error("Chart bar colors must be empty or #rrggbb");
    }
    return { tag: tag.id, label: label.trim(), color };
  });
  if (typeof max !== "number" || !Number.isFinite(max) || max < 0) {
    throw new Error("Chart maximum must be 0 (automatic) or a positive number");
  }
  return { bars: parsed, max };
}

export function parseOptionList(value: unknown, tag: Tag): ChoiceOption[] {
  if (!Array.isArray(value) || value.length > limits.options) {
    throw new Error(`Use up to ${limits.options} options`);
  }
  const seen = new Set<number>();
  return Array.from(value, (raw): ChoiceOption => {
    const option = fields(raw, ["value", "label"]);
    const optionValue = option.value;
    if (typeof optionValue !== "number" || !Number.isFinite(optionValue) || seen.has(optionValue)) {
      throw new Error("Option values must be different finite numbers");
    }
    if (tag.type === "boolean" && optionValue !== 0 && optionValue !== 1) {
      throw new Error("Options for an on/off tag use the values 0 and 1");
    }
    seen.add(optionValue);
    return { value: optionValue, label: text(option.label, "Option label", limits.label) };
  });
}

export function fitOf(value: unknown, noun: string) {
  const mode = imageFits.find((entry) => entry === value);
  if (!mode) {
    throw new Error(`${noun} fit must be ${imageFits.join(", ")}`);
  }
  return mode;
}

export function parseSvgBinding(raw: unknown, catalog: Tag[]): SvgBinding {
  const binding = fields(raw, ["selector", "prop", "tag", "onColor", "offColor", "min", "max"]);
  const { selector, onColor, offColor, min, max } = binding;
  if (
    typeof selector !== "string" ||
    (selector !== "" && !(selector.startsWith("#") && svgIdPattern.test(selector.slice(1))))
  ) {
    throw new Error("SVG binding selector must be empty or #id");
  }
  const prop = svgProps.find((entry) => entry === binding.prop);
  if (!prop) {
    throw new Error(`SVG binding property must be ${svgProps.join(", ")}`);
  }
  const tag = catalog.find((entry) => entry.id === binding.tag);
  if (!tag) {
    throw new Error("SVG binding needs a known tag");
  }
  const isBindingColor = (value: unknown) =>
    typeof value === "string" && (value === "" || hexColor.test(value));
  if (!isBindingColor(onColor) || !isBindingColor(offColor)) {
    throw new Error("SVG binding colors must be empty or #rrggbb");
  }
  if (
    typeof min !== "number" ||
    typeof max !== "number" ||
    !Number.isFinite(min) ||
    !Number.isFinite(max) ||
    min >= max
  ) {
    throw new Error("SVG binding range needs finite numbers with min below max");
  }
  return {
    selector,
    prop,
    tag: tag.id,
    onColor: String(onColor),
    offColor: String(offColor),
    min,
    max,
  };
}

// Markup is stored sanitised, so a saved drawing renders the same wherever it is loaded.
export function parseSvg(widget: Record<string, unknown>, catalog: Tag[]) {
  const { markup, bindings } = widget;
  if (typeof markup !== "string" || markup.length > limits.svgMarkup) {
    throw new Error(`SVG markup must be text up to ${limits.svgMarkup} characters`);
  }
  const clean = sanitizeSvg(markup).replace(htmlSpace, "");
  if (clean !== "" && !svgRoot.test(clean)) {
    throw new Error("SVG markup must start with an <svg> element");
  }
  if (!Array.isArray(bindings) || bindings.length > limits.svgBindings) {
    throw new Error(`Use up to ${limits.svgBindings} SVG bindings`);
  }
  return {
    markup: clean,
    fit: fitOf(widget.fit, "SVG"),
    bindings: Array.from(bindings, (binding) => parseSvgBinding(binding, catalog)),
  };
}

// Same addresses as image links: absolute http(s) or a same-origin path, so no script or data URL reaches the page.
export function parseCamera(widget: Record<string, unknown>) {
  const { url, refreshMs } = widget;
  if (typeof url !== "string") {
    throw new Error(
      `Camera URL must be empty or an http(s) or / URL up to ${limits.imageUrl} characters`,
    );
  }
  if (url !== "" && (url.length > limits.imageUrl || !isImageUrl(url))) {
    throw new Error(
      `Camera URL must be empty or an http(s) or / URL up to ${limits.imageUrl} characters`,
    );
  }
  const { min, max } = limits.cameraRefresh;
  if (typeof refreshMs !== "number" || !Number.isInteger(refreshMs)) {
    throw new Error(`Camera refresh must be 0 (live stream) or ${min}–${max} ms`);
  }
  if (refreshMs !== 0 && (refreshMs < min || refreshMs > max)) {
    throw new Error(`Camera refresh must be 0 (live stream) or ${min}–${max} ms`);
  }
  return { url, fit: fitOf(widget.fit, "Camera"), refreshMs };
}

export const propKey = /^[A-Za-z][A-Za-z0-9_]{0,63}$/;

// The plugin is a folder on the station; a layout may name one that is not installed yet, so only its shape is checked.
export function parseCustom(widget: Record<string, unknown>) {
  const { plugin, props } = widget;
  if (typeof plugin !== "string" || (plugin !== "" && !pluginPattern.test(plugin))) {
    throw new Error("Custom widget plugin must be empty or a lowercase folder name");
  }
  if (!isRecord(props) || Object.keys(props).length > limits.customProps) {
    throw new Error(`Custom widget props must be an object of up to ${limits.customProps} entries`);
  }
  const parsed = Object.entries(props).map(([key, value]): [string, CustomProp] => {
    const isFlag = typeof value === "boolean";
    const isNumber = typeof value === "number" && Number.isFinite(value);
    const isText =
      typeof value === "string" && value.length <= limits.customText && !/\p{Cc}/u.test(value);
    if (!propKey.test(key) || !(isFlag || isNumber || isText)) {
      throw new Error(
        `Custom widget prop ${key} needs a name and a number, on/off or text up to ${limits.customText} characters`,
      );
    }
    return [key, value as CustomProp];
  });
  return { plugin, props: Object.fromEntries(parsed) };
}

// Engineers paste or upload drawings that operator screens render inline, so markup is rebuilt from an allowlist:
// unknown elements lose their tags, scripting elements vanish with their content, and no event handler or script URL
// survives. backend/uptime_hmi/widgets/svg.py mirrors every step so both sides store the same markup.
const space = "[ \\t\\n\\r\\f]";
const tagPattern = new RegExp(
  `<(/?)([a-zA-Z][a-zA-Z0-9:_.-]*)((?:${space}+[^ \\t\\n\\r\\f"'<>/=]+` +
    `(?:${space}*=${space}*(?:"[^"]*"|'[^']*'|[^ \\t\\n\\r\\f"'<>=\`]+))?)*)${space}*(/?)>`,
  "y",
);
const attrPattern = new RegExp(
  `${space}+([^ \\t\\n\\r\\f"'<>/=]+)(?:${space}*=${space}*(?:"([^"]*)"|'([^']*)'|([^ \\t\\n\\r\\f"'<>=\`]+)))?`,
  "g",
);
const attrName = /^[a-zA-Z_:][a-zA-Z0-9_:.-]*$/;

const elements = [
  "svg",
  "g",
  "defs",
  "symbol",
  "use",
  "switch",
  "path",
  "rect",
  "circle",
  "ellipse",
  "line",
  "polyline",
  "polygon",
  "text",
  "tspan",
  "textPath",
  "title",
  "desc",
  "linearGradient",
  "radialGradient",
  "stop",
  "clipPath",
  "mask",
  "pattern",
  "marker",
  "image",
  "filter",
  "feBlend",
  "feColorMatrix",
  "feComponentTransfer",
  "feComposite",
  "feDropShadow",
  "feFlood",
  "feFuncA",
  "feFuncB",
  "feFuncG",
  "feFuncR",
  "feGaussianBlur",
  "feMerge",
  "feMergeNode",
  "feMorphology",
  "feOffset",
  "feTurbulence",
  "animate",
  "animateTransform",
  "animateMotion",
  "set",
  "mpath",
];
const allowed = new Map(elements.map((name) => [name.toLowerCase(), name]));
const dropWithContent = new Set([
  "script",
  "foreignobject",
  "iframe",
  "object",
  "embed",
  "noscript",
  "template",
  "metadata",
]);
const rasterData = /^data:image\/(png|jpe?g|gif|webp);/;

function closing(
  source: string,
  name: string,
  from: number,
): { start: number; end: number } | null {
  const close = new RegExp(`</${name}${space}*>`, "ig");
  close.lastIndex = from;
  const match = close.exec(source);
  return match ? { start: match.index, end: close.lastIndex } : null;
}

// Browsers decode entities in attribute values before reading a URL, so `java&#115;cript:` must count as a script URL.
function normalized(value: string): string {
  return value
    .replace(/&#x([0-9a-f]+);?/gi, (_, hex: string) => codePoint(hex, 16))
    .replace(/&#([0-9]+);?/g, (_, dec: string) => codePoint(dec, 10))
    .replace(/&colon;/gi, ":")
    .replace(/&tab;/gi, "\t")
    .replace(/&newline;/gi, "\n")
    .split("")
    .filter((c) => c.charCodeAt(0) > 0x20)
    .join("")
    .toLowerCase();
}

function codePoint(digits: string, base: number): string {
  const n = digits.length <= 8 ? parseInt(digits, base) : 0x110000;
  return n > 0x10ffff ? "\ufffd" : String.fromCodePoint(n);
}
const scriptUrl = (flat: string) => flat.includes("javascript:") || flat.includes("vbscript:");

function unsafeValue(value: string): boolean {
  const flat = normalized(value);
  return scriptUrl(flat) || (flat.startsWith("data:") && !rasterData.test(flat));
}

function attributes(raw: string): string {
  let out = "";
  for (const match of raw.matchAll(attrPattern)) {
    const name = match[1];
    const value = match[2] ?? match[3] ?? match[4] ?? "";
    const lower = name.toLowerCase();
    const local = lower.slice(lower.lastIndexOf(":") + 1);
    if (!attrName.test(name) || local.startsWith("on") || unsafeValue(value)) continue;
    // An animation that targets a link could swap in a script URL after sanitising.
    if (local === "attributename" && ["href", "xlink:href"].includes(normalized(value))) continue;
    out += ` ${name}="${value.replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;")}"`;
  }
  return out;
}

// Style sheets stay inside the widget's shadow root; imports and script URLs are removed.
function styleSheet(css: string): string {
  const text = css.replace(/<!\[CDATA\[/g, "").replace(/\]\]>/g, "");
  if (scriptUrl(normalized(text))) return "";
  return text.replace(/@import/gi, "").replace(/</g, "&lt;");
}

export function sanitizeSvg(markup: string): string {
  let out = "";
  let at = 0;
  while (at < markup.length) {
    const lt = markup.indexOf("<", at);
    if (lt === -1) {
      out += markup.slice(at);
      break;
    }
    out += markup.slice(at, lt);
    if (markup.startsWith("<!--", lt)) {
      const end = markup.indexOf("-->", lt + 4);
      at = end === -1 ? markup.length : end + 3;
      continue;
    }
    if (markup.startsWith("<!", lt) || markup.startsWith("<?", lt)) {
      const end = markup.indexOf(">", lt + 2);
      at = end === -1 ? markup.length : end + 1;
      continue;
    }
    tagPattern.lastIndex = lt;
    const tag = tagPattern.exec(markup);
    if (!tag) {
      out += "&lt;";
      at = lt + 1;
      continue;
    }
    at = tagPattern.lastIndex;
    const [, slash, rawName, rawAttrs, selfClosing] = tag;
    const name = rawName.toLowerCase();
    if (!slash && !selfClosing && (dropWithContent.has(name) || name === "style")) {
      const close = closing(markup, name, at);
      if (name === "style" && close)
        out += `<style>${styleSheet(markup.slice(at, close.start))}</style>`;
      at = close ? close.end : markup.length;
      continue;
    }
    const canonical = allowed.get(name);
    if (!canonical) continue;
    out += slash
      ? `</${canonical}>`
      : `<${canonical}${attributes(rawAttrs)}${selfClosing ? "/" : ""}>`;
  }
  return out;
}

export const svgRoot = /^<svg[ \t\n\r\f/>]/i;
export const svgIdPattern = /^[A-Za-z_][A-Za-z0-9_.:-]{0,63}$/;

// Element ids a binding can target, in document order.
export function svgIds(markup: string): string[] {
  const ids = [...markup.matchAll(/[ \t\n\r\f]id[ \t\n\r\f]*=[ \t\n\r\f]*(?:"([^"]*)"|'([^']*)')/g)]
    .map((m) => m[1] ?? m[2])
    .filter((id) => svgIdPattern.test(id));
  return [...new Set(ids)];
}

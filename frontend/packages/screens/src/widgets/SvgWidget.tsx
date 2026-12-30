import { TagChoices } from "./TagChoices.tsx";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { Plus, Shapes, Trash2 } from "lucide-react";
import { limits, svgProps, type SvgBinding, type Widget } from "@uptimehmi/model/screens.ts";
import { sanitizeSvg, svgIds, svgRoot } from "@uptimehmi/model/svg.ts";
import type { Tag, Values } from "@uptimehmi/model/tags.ts";
import { newSvgBinding, svgFits, svgOutput } from "../plugins/customWidgets.ts";

type Drawing = Extract<Widget, { kind: "svg" }>;

const propNames: Record<SvgBinding["prop"], string> = {
  fill: "Fill color",
  stroke: "Stroke color",
  opacity: "Opacity",
  rotate: "Rotate",
  visible: "Visible",
  text: "Text",
};
const propHints: Record<SvgBinding["prop"], string> = {
  fill: "On/off picks a color; a number blends from off to on across min–max.",
  stroke: "On/off picks a color; a number blends from off to on across min–max.",
  opacity: "Fades from transparent at min to opaque at max; off is transparent.",
  rotate: "Turns about the element center between min and max degrees; off is min.",
  visible: "Shows while on, or while a number is within min–max.",
  text: "Replaces the element text with the live value.",
};
// The shadow root keeps the drawing's own <style> rules from reaching the rest of the screen.
const frame =
  ":host{display:block;width:100%;height:100%}svg{display:block;width:100%;height:100%}";

function target(root: ShadowRoot, selector: string): SVGElement | null {
  return selector
    ? (root.getElementById(selector.slice(1)) as SVGElement | null)
    : root.querySelector("svg");
}

export function SvgWidget({
  widget,
  values,
  catalog,
}: {
  widget: Drawing;
  values: Values;
  catalog: readonly Tag[];
}) {
  const host = useRef<HTMLDivElement>(null);
  const markup = useMemo(() => sanitizeSvg(widget.markup), [widget.markup]);

  useLayoutEffect(() => {
    const element = host.current;
    if (!element || !markup) return;
    const root = element.shadowRoot ?? element.attachShadow({ mode: "open" });
    root.innerHTML = `<style>${frame}</style>${markup}`;
    const svg = root.querySelector("svg");
    if (!svg) return;
    const width = parseFloat(svg.getAttribute("width") ?? "");
    const height = parseFloat(svg.getAttribute("height") ?? "");
    if (!svg.hasAttribute("viewBox") && width > 0 && height > 0)
      svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
    svg.setAttribute("preserveAspectRatio", svgFits[widget.fit]);
  }, [markup, widget.fit]);

  useLayoutEffect(() => {
    const root = host.current?.shadowRoot;
    if (!root || !markup) return;
    for (const binding of widget.bindings) {
      const element = target(root, binding.selector);
      if (!element) continue;
      const unit = catalog.find((t) => t.id === binding.tag)?.unit ?? "";
      const output = svgOutput(binding, values[binding.tag], unit);
      const { style } = element;
      switch (binding.prop) {
        case "fill":
          style.fill = output ?? "";
          break;
        case "stroke":
          style.stroke = output ?? "";
          break;
        case "opacity":
          style.opacity = output ?? "";
          break;
        case "visible":
          style.visibility = output ?? "";
          break;
        case "rotate":
          style.transformBox = "fill-box";
          style.transformOrigin = "center";
          style.transform = output ?? "";
          break;
        case "text":
          if (output !== null) element.textContent = output;
      }
    }
  }, [markup, widget.fit, widget.bindings, values, catalog]);

  if (!markup) {
    return (
      <div className="sb-image-empty">
        <Shapes size={28} aria-hidden="true" />
        <span>{widget.label}</span>
        <small>No drawing yet</small>
      </div>
    );
  }
  return <div ref={host} className="sb-svg" role="img" aria-label={widget.label} />;
}

export function SvgInspector({
  widget,
  catalog,
  onChange,
}: {
  widget: Drawing;
  catalog: readonly Tag[];
  onChange: (next: Drawing, typing?: boolean) => void;
}) {
  const [error, setError] = useState("");
  const ids = useMemo(() => svgIds(sanitizeSvg(widget.markup)), [widget.markup]);
  const setBinding = (i: number, patch: Partial<SvgBinding>) =>
    onChange({
      ...widget,
      bindings: widget.bindings.map((b, j) => (j === i ? { ...b, ...patch } : b)),
    });

  function upload(file: File | undefined) {
    if (!file) return;
    if (file.size > limits.svgMarkup)
      return setError(`Use an SVG file under ${Math.floor(limits.svgMarkup / 1000)} KB.`);
    file.text().then(
      (text) => {
        const markup = sanitizeSvg(text).trim();
        if (!svgRoot.test(markup)) return setError("That file holds no <svg> drawing.");
        if (markup.length > limits.svgMarkup)
          return setError(`Use an SVG file under ${Math.floor(limits.svgMarkup / 1000)} KB.`);
        setError("");
        onChange({ ...widget, markup });
      },
      () => setError("Could not read that file."),
    );
  }

  return (
    <>
      <label>
        Upload SVG
        <input
          type="file"
          accept=".svg,image/svg+xml"
          onChange={(e) => {
            upload(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </label>
      <label>
        SVG markup
        <textarea
          className="sb-code"
          rows={6}
          maxLength={limits.svgMarkup}
          spellCheck={false}
          value={widget.markup}
          placeholder='<svg viewBox="0 0 100 100">…</svg>'
          onChange={(e) => onChange({ ...widget, markup: e.target.value }, true)}
        />
      </label>
      {error ? (
        <small className="danger">{error}</small>
      ) : (
        <small>Scripts, event handlers and external pages are removed when saved.</small>
      )}
      <small>
        {ids.length
          ? `Element ids: ${ids.map((id) => `#${id}`).join(", ")}`
          : "Give elements an id to bind them."}
      </small>
      {widget.bindings.map((binding, i) => (
        <fieldset key={i} className="sb-svg-binding">
          <legend>Binding {i + 1}</legend>
          <label>
            Element
            <select
              value={binding.selector}
              onChange={(e) => setBinding(i, { selector: e.target.value })}
            >
              <option value="">Whole drawing</option>
              {binding.selector && !ids.includes(binding.selector.slice(1)) && (
                <option value={binding.selector} disabled>
                  {binding.selector} (missing)
                </option>
              )}
              {ids.map((id) => (
                <option key={id} value={`#${id}`}>
                  #{id}
                </option>
              ))}
            </select>
          </label>
          <label>
            Property
            <select
              value={binding.prop}
              onChange={(e) => {
                const prop = svgProps.find((p) => p === e.target.value);
                if (prop) setBinding(i, { prop });
              }}
            >
              {svgProps.map((p) => (
                <option key={p} value={p}>
                  {propNames[p]}
                </option>
              ))}
            </select>
          </label>
          <label>
            Tag
            <select value={binding.tag} onChange={(e) => setBinding(i, { tag: e.target.value })}>
              {!catalog.some((t) => t.id === binding.tag) && (
                <option value={binding.tag} disabled>
                  Choose a tag
                </option>
              )}
              <TagChoices tags={catalog} />
            </select>
          </label>
          {(binding.prop === "fill" || binding.prop === "stroke") && (
            <div className="sb-box">
              <label>
                On color
                <input
                  type="color"
                  value={binding.onColor || "#22c55e"}
                  onChange={(e) => setBinding(i, { onColor: e.target.value })}
                />
              </label>
              <label>
                Off color
                <input
                  type="color"
                  value={binding.offColor || "#94a3b8"}
                  onChange={(e) => setBinding(i, { offColor: e.target.value })}
                />
              </label>
            </div>
          )}
          {binding.prop !== "text" && (
            <div className="sb-box">
              <label>
                Min
                <input
                  type="number"
                  step="any"
                  value={binding.min}
                  onChange={(e) => {
                    const min = Number(e.target.value);
                    if (e.target.value !== "" && Number.isFinite(min) && min < binding.max)
                      setBinding(i, { min });
                  }}
                />
              </label>
              <label>
                Max
                <input
                  type="number"
                  step="any"
                  value={binding.max}
                  onChange={(e) => {
                    const max = Number(e.target.value);
                    if (e.target.value !== "" && Number.isFinite(max) && max > binding.min)
                      setBinding(i, { max });
                  }}
                />
              </label>
            </div>
          )}
          <small>{propHints[binding.prop]}</small>
          <button
            className="sb-remove"
            onClick={() =>
              onChange({ ...widget, bindings: widget.bindings.filter((_, j) => j !== i) })
            }
          >
            <Trash2 size={14} />
            Remove binding
          </button>
        </fieldset>
      ))}
      <button
        disabled={!catalog.length || widget.bindings.length >= limits.svgBindings}
        onClick={() =>
          onChange({
            ...widget,
            bindings: [...widget.bindings, newSvgBinding(ids, catalog[0]?.id ?? "")],
          })
        }
      >
        <Plus size={14} />
        Add binding
      </button>
    </>
  );
}

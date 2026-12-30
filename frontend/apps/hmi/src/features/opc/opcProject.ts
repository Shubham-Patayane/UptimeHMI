import { parseSource, type FoundItem, type Mapping, type Source } from "@uptimehmi/model/opc.ts";
import { parseModbus, type ModbusSource } from "@uptimehmi/model/modbus.ts";
import type { Program } from "@uptimehmi/model/program.ts";
import {
  acceptsTag,
  blankPage,
  buttonAccepts,
  defaultSize,
  limits,
  placeInRows,
  type Layout,
  type Page,
  type Widget,
} from "@uptimehmi/model/screens.ts";
import type { Tag } from "@uptimehmi/model/tags.ts";
import { newId } from "@uptimehmi/model/newId.ts";
import { widgetTags } from "@uptimehmi/screens/layout/components.ts";
import { newStyle } from "@uptimehmi/screens/layout/variants.ts";

// A tag keeps its ID when its address or its PLC changes. Everything that names the tag goes on working:
// screens, sequences, presets, alarms, scripts, reports, data logging and other projects.

// Pages, component definitions and the template, named the way the engineer finds them in the designer.
function surfaces(layout: Layout) {
  return [
    ...layout.pages.map((p) => ({ name: p.name, body: p })),
    ...layout.components.map((c) => ({ name: `component ${c.name}`, body: c })),
    ...(layout.template ? [{ name: "the template", body: layout.template }] : []),
  ];
}

// An instance drives a tag when the tag is bound to one of its writable parameters.
function drivesWrites(layout: Layout, widget: Widget, tag: Tag, updated: Tag): boolean {
  if (widget.kind === "component") {
    const params = layout.components.find((c) => c.id === widget.component)?.params ?? [];
    return params.some((p) => p.writable && widget.bindings[p.id] === tag.id);
  }
  return (
    widget.tag === tag.id &&
    !(widget.kind === "button"
      ? buttonAccepts(widget.action, updated)
      : acceptsTag(widget.kind, updated))
  );
}

// Sequence steps that read or write the tag, named by the step numbers the operator sees.
function sequenceSteps(program: Program, id: string, writesOnly = false): string[] {
  return program.steps.flatMap((step, i) =>
    "tag" in step && step.tag === id && (!writesOnly || step.kind === "write")
      ? [`sequence step ${i + 1}`]
      : [],
  );
}

type Field = Tag & { writable: boolean };

/** Refuses removals, retypes and read-only changes that would break a widget or a sequence step. */
function checkUse(layout: Layout, before: Field[], after: Field[], program?: Program) {
  const all = surfaces(layout);
  for (const tag of before) {
    const updated = after.find((t) => t.id === tag.id);
    if (!updated || updated.type !== tag.type) {
      const used = all
        .filter(
          ({ body }) =>
            body.widgets.some((w) => widgetTags(w).includes(tag.id)) ||
            body.layers.some((l) => l.tag === tag.id),
        )
        .map((s) => s.name);
      const steps = program ? sequenceSteps(program, tag.id) : [];
      if (used.length || steps.length) {
        const fix = [
          used.length && "its widgets in Screen designer",
          steps.length && "those steps in Sequences",
        ]
          .filter(Boolean)
          .join(" and ");
        throw new Error(
          `“${tag.label}” is used on ${[...used, ...steps].join(", ")}. Rebind or remove ${fix} first.`,
        );
      }
    } else if (tag.writable && !updated.writable) {
      const controls = all
        .filter(({ body }) => body.widgets.some((w) => drivesWrites(layout, w, tag, updated)))
        .map((s) => s.name);
      const steps = program ? sequenceSteps(program, tag.id, true) : [];
      if (controls.length || steps.length) {
        const fix = [
          controls.length && "them in Screen designer",
          steps.length && "those steps in Sequences",
        ]
          .filter(Boolean)
          .join(" and ");
        throw new Error(
          `“${tag.label}” drives controls on ${[...controls, ...steps].join(", ")}. Rebind or remove ${fix} before blocking writes.`,
        );
      }
    }
  }
}

/** The patch for changed OPC UA settings, when no screen or sequence step stands in the way. */
export function changeSource(
  layout: Layout,
  source: Source,
  next: Source,
  program?: Program,
): { opc: Source } {
  const opc = parseSource(next);
  checkUse(layout, source.tags, opc.tags, program);
  return { opc };
}

/** Read-only mappings for variables found on the PLC. A name that is taken gets its folder in front. */
export function mappingsFor(found: FoundItem[], tags: Tag[]): Mapping[] {
  const taken = new Set(tags.map((tag) => tag.label.toLowerCase()));
  const clean = (text: string) => text.replace(/\p{Cc}/gu, " ").trim();
  return found.map((item) => {
    const name = clean(item.label) || "Unnamed";
    const parent = clean(item.path.split(" / ").at(-1) ?? "");
    const wanted = taken.has(name.toLowerCase()) && parent ? `${parent} ${name}` : name;
    let label = wanted.slice(0, 48).trim();
    for (let n = 2; taken.has(label.toLowerCase()); n++)
      label = `${wanted.slice(0, 47 - String(n).length).trim()} ${n}`;
    taken.add(label.toLowerCase());
    const number = item.type === "number";
    return {
      id: `ua_${newId()}`,
      label,
      type: item.type,
      node: item.node,
      unit: clean(item.unit ?? "").slice(0, 16),
      min: number ? (item.min ?? 0) : 0,
      max: number ? (item.max ?? 100) : 1,
      writable: false,
    };
  });
}

/** The same as `changeSource`, for Modbus devices. */
export function changeModbus(
  layout: Layout,
  source: ModbusSource,
  next: ModbusSource,
  program: Program,
): { modbus: ModbusSource } {
  const modbus = parseModbus(next);
  checkUse(layout, source.tags, modbus.tags, program);
  return { modbus };
}

export function operatorPage(layout: Layout, selected: Mapping[], title = "OPC UA"): Page {
  let name = title;
  for (let n = 2; layout.pages.some((p) => p.name.toLowerCase() === name.toLowerCase()); n++)
    name = `${title} ${n}`;
  if (!selected.length || selected.length > limits.widgets)
    throw new Error(`Select 1–${limits.widgets} tags`);
  const page = blankPage(newId(), name);
  const kindOf = (t: Mapping) =>
    t.type === "boolean" ? ("indicator" as const) : ("gauge" as const);
  const spots = placeInRows(
    selected.map((t) => defaultSize[kindOf(t)]),
    page.width,
  );
  const bottom = Math.max(...spots.map(([, y], i) => y + defaultSize[kindOf(selected[i])][1]));
  const widgets = selected.map((t, i): Widget => {
    const [w, h] = defaultSize[kindOf(t)];
    return {
      id: newId(),
      label: t.label,
      kind: kindOf(t),
      tag: t.id,
      layer: page.layers[0].id,
      x: spots[i][0],
      y: spots[i][1],
      w,
      h,
      style: newStyle(kindOf(t)),
    };
  });
  return { ...page, height: Math.max(page.height, bottom + 20), widgets };
}

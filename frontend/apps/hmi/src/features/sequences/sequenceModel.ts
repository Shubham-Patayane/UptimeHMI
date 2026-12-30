import { Clock3, GitBranch, Hourglass, Repeat2, SlidersHorizontal } from "lucide-react";
import type { Step } from "@uptimehmi/model/program.ts";
import { tags, type Tag, type Value } from "@uptimehmi/model/tags.ts";

export type Choices = { readable: Tag[]; writable: Tag[] };
export type Lookup = (id: string) => Tag;

export const kinds = {
  write: { label: "Write", icon: SlidersHorizontal },
  wait: { label: "Wait", icon: Clock3 },
  until: { label: "Wait until", icon: Hourglass },
  jump: { label: "Jump if", icon: GitBranch },
  repeat: { label: "Repeat", icon: Repeat2 },
};

const initial = (tag: Tag): Value => (tag.type === "boolean" ? true : tag.min);

export function newStep(
  kind: Step["kind"],
  position: number,
  { readable, writable }: Choices,
): Step {
  const output = writable[0] ?? tags.find((t) => t.id === "pump")!;
  const input =
    readable.find((t) => t.id === "level") ?? readable[0] ?? tags.find((t) => t.id === "level")!;
  const condition = {
    tag: input.id,
    op: input.type === "boolean" ? ("==" as const) : (">=" as const),
    value: initial(input),
  };
  switch (kind) {
    case "write":
      return { kind, tag: output.id, value: initial(output) };
    case "wait":
      return { kind, seconds: 2 };
    case "until":
      return { kind, ...condition, timeout: 30 };
    case "jump":
      return { kind, ...condition, to: 1 };
    case "repeat":
      return { kind, to: Math.max(1, position - 1), times: 1 };
  }
}

// A removed mapping still shows by ID; validation then reports the step.
export const lookup =
  (known: Tag[]): Lookup =>
  (id) =>
    known.find((t) => t.id === id) ?? {
      id,
      label: id,
      unit: "",
      type: "number",
      min: 0,
      max: 0,
      writable: false,
    };
export const numberText = (n: number) => (Number.isFinite(n) ? n : "");
export const stepNumber = (n: number) => String(n).padStart(2, "0");

function format(value: Value, tag: Tag) {
  if (typeof value === "boolean") return value ? "On" : "Off";
  return Number.isFinite(value) ? `${value} ${tag.unit}`.trim() : "—";
}

export function summary(step: Step, tagById: Lookup) {
  if (step.kind === "wait") return `${numberText(step.seconds)} s`;
  if (step.kind === "repeat") return `From ${step.to || "?"} · ${numberText(step.times)}× more`;
  const tag = tagById(step.tag);
  const comparison = `${tag.label} ${step.kind === "write" ? "→" : step.op} ${format(step.value, tag)}`;
  return step.kind === "jump" ? `${comparison} → ${step.to || "?"}` : comparison;
}

// Track the target instruction through moves and insertions. A deleted target
// must be explicitly replaced, never silently redirected to its successor.
export function retarget(before: Step[], after: Step[]): Step[] {
  return after.map((step) => {
    if (!("to" in step) || !before.includes(step)) return step;
    return { ...step, to: after.indexOf(before[step.to - 1]) + 1 };
  });
}

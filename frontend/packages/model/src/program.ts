import type { Mapping } from "./opc.ts";
import { tags, validateWrite, type Tag, type Value } from "./tags.ts";

export const limits = {
  steps: 64,
  name: 60,
  seconds: 120,
  repeats: 20,
  executions: 500,
  duration: 600,
};
export const operators = [">=", "<=", "==", "!=", ">", "<"] as const;
export const noSimulator =
  "Simulator tags are not available while a client PC runs this project's sequences";
/** `simulator: false` when a client PC hosts the sequences: a client has no simulator, only its PLC session. */
export type ProgramRules = { mappings?: Mapping[]; simulator?: boolean };
export type Condition = { tag: string; op: (typeof operators)[number]; value: Value };

// All destinations and the run cursor use the step numbers shown to the operator.
export type Step =
  | { kind: "write"; tag: string; value: Value }
  | { kind: "wait"; seconds: number }
  | ({ kind: "until"; timeout: number } & Condition)
  | ({ kind: "jump"; to: number } & Condition)
  | { kind: "repeat"; to: number; times: number };

export type Program = { name: string; steps: Step[] };
export type RunState = {
  status: "idle" | "running" | "stopped" | "completed" | "failed";
  message: string;
  step: number;
  elapsed: number;
  stepElapsed: number;
  executed: number;
};

export const defaultProgram: Program = {
  name: "Tank rinse cycle",
  steps: [
    { kind: "write", tag: "speed", value: 70 },
    { kind: "write", tag: "target", value: 68 },
    { kind: "write", tag: "pump", value: false },
    { kind: "jump", tag: "level", op: "<=", value: 62, to: 7 },
    { kind: "write", tag: "drain", value: true },
    { kind: "until", tag: "level", op: "<=", value: 62, timeout: 20 },
    { kind: "write", tag: "drain", value: false },
    { kind: "write", tag: "pump", value: true },
    { kind: "until", tag: "level", op: ">=", value: 67, timeout: 45 },
    { kind: "wait", seconds: 2 },
    { kind: "repeat", to: 3, times: 1 },
  ],
};

function record(input: unknown): Record<string, unknown> {
  if (!input || typeof input !== "object" || Array.isArray(input))
    throw new Error("Expected an object");
  return input as Record<string, unknown>;
}

function integer(value: unknown, max: number, label: string): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1 || value > max) {
    throw new Error(`${label} must be a whole number from 1 to ${max}`);
  }
  return value;
}

function duration(value: unknown): number {
  if (
    typeof value !== "number" ||
    !Number.isInteger(value * 2) ||
    value < 0.5 ||
    value > limits.seconds
  ) {
    throw new Error(`Use 0.5 to ${limits.seconds} seconds in half-second increments`);
  }
  return value;
}

function signal(id: unknown, { mappings = [], simulator = true }: ProgramRules): Tag | undefined {
  const tag = mappings.find((t) => t.id === id) ?? tags.find((t) => t.id === id);
  if (tag && !simulator && !("node" in tag)) throw new Error(noSimulator);
  return tag;
}

function condition(step: Record<string, unknown>, rules: ProgramRules): Condition {
  const tag = signal(step.tag, rules);
  const op = operators.find((o) => o === step.op);
  const value = step.value;
  if (!tag || !op) throw new Error("Choose a valid tag and comparison");
  if (tag.type === "boolean") {
    if (typeof value !== "boolean" || (op !== "==" && op !== "!=")) {
      throw new Error("Use equality or inequality with an on/off value");
    }
  } else if (
    typeof value !== "number" ||
    !Number.isFinite(value) ||
    value < tag.min ||
    value > tag.max
  ) {
    throw new Error(`${tag.label} must be between ${tag.min} and ${tag.max}`);
  }
  return { tag: tag.id, op, value };
}

function writeStep(
  tag: unknown,
  value: unknown,
  { mappings = [], simulator = true }: ProgramRules,
): Step {
  if (typeof tag !== "string") throw new Error("Choose a writable tag");
  const mapping = mappings.find((t) => t.id === tag);
  if (!mapping) {
    if (!simulator && tags.some((t) => t.id === tag)) throw new Error(noSimulator);
    validateWrite(tag, value);
    return { kind: "write", tag, value };
  }
  if (!mapping.writable)
    throw new Error(
      `${mapping.label} is read-only. An engineer can allow HMI writes in PLC connection.`,
    );
  if (typeof value !== mapping.type || (typeof value === "number" && !Number.isFinite(value))) {
    throw new Error(`Expected ${mapping.type} for ${mapping.label}`);
  }
  if (typeof value === "number" && (value < mapping.min || value > mapping.max)) {
    throw new Error(`${mapping.label} must be between ${mapping.min} and ${mapping.max}`);
  }
  return { kind: "write", tag, value: value as Value };
}

function parseStep(input: unknown, position: number, count: number, rules: ProgramRules): Step {
  const step = record(input);
  const { kind } = step;
  switch (kind) {
    case "write":
      return writeStep(step.tag, step.value, rules);
    case "wait":
      return { kind, seconds: duration(step.seconds) };
    case "until":
      return { kind, ...condition(step, rules), timeout: duration(step.timeout) };
    case "jump":
      return { kind, ...condition(step, rules), to: integer(step.to, count, "Destination") };
    case "repeat":
      if (position === 1) throw new Error("Repeat needs an earlier step");
      return {
        kind,
        to: integer(step.to, position - 1, "Destination"),
        times: integer(step.times, limits.repeats, "Repeats"),
      };
    default:
      throw new Error("Unknown step type");
  }
}

/** Writes may target simulator tags or OPC UA mappings marked writable; conditions may read any of them. */
export function parseProgram(input: unknown, rules: ProgramRules = {}): Program {
  const { name, steps } = record(input);
  if (typeof name !== "string" || name.length > limits.name || !name.trim()) {
    throw new Error(`Enter a sequence name of 1 to ${limits.name} characters`);
  }
  if (!Array.isArray(steps) || !steps.length || steps.length > limits.steps) {
    throw new Error(`A sequence needs 1 to ${limits.steps} steps`);
  }
  return {
    name: name.trim(),
    steps: Array.from(steps, (step, i) => {
      try {
        return parseStep(step, i + 1, steps.length, rules);
      } catch (error) {
        throw new Error(
          `Step ${i + 1}: ${error instanceof Error ? error.message : "Invalid step"}`,
        );
      }
    }),
  };
}

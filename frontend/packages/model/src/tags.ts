export type Value = number | boolean;
export type Values = Record<string, Value>;
/** OPC UA StatusCode name, source timestamp (ms) and whether the reading is usable. */
export type Quality = { status: string; sourceAt: number | null; good: boolean; stale: boolean };
export type Qualities = Record<string, Quality>;
export type Tag = {
  id: string;
  label: string;
  unit: string;
  type: "number" | "boolean";
  min: number;
  max: number;
  writable: boolean;
  /** Fixed display decimals; unset picks them from the value and the display range. */
  decimals?: number;
};

export const tags: Tag[] = [
  {
    id: "level",
    label: "Tank level",
    unit: "%",
    type: "number",
    min: 0,
    max: 100,
    writable: false,
  },
  {
    id: "flow",
    label: "Inlet flow",
    unit: "L/min",
    type: "number",
    min: 0,
    max: 120,
    writable: false,
  },
  {
    id: "temperature",
    label: "Water temperature",
    unit: "°C",
    type: "number",
    min: 0,
    max: 60,
    writable: false,
  },
  {
    id: "pressure",
    label: "Line pressure",
    unit: "bar",
    type: "number",
    min: 0,
    max: 6,
    writable: false,
  },
  { id: "pump", label: "Feed pump", unit: "", type: "boolean", min: 0, max: 1, writable: true },
  {
    id: "target",
    label: "Target level",
    unit: "%",
    type: "number",
    min: 10,
    max: 95,
    writable: true,
  },
  {
    id: "speed",
    label: "Pump speed",
    unit: "%",
    type: "number",
    min: 15,
    max: 100,
    writable: true,
  },
  { id: "drain", label: "Drain valve", unit: "", type: "boolean", min: 0, max: 1, writable: true },
];

export function validateWrite(id: string, value: unknown): asserts value is Value {
  const tag = tags.find((t) => t.id === id);
  if (!tag?.writable) throw new Error("Unknown or read-only tag");
  if (typeof value !== tag.type) throw new Error(`Expected ${tag.type} for ${tag.label}`);
  if (
    typeof value === "number" &&
    (!Number.isFinite(value) || value < tag.min || value > tag.max)
  ) {
    throw new Error(`${tag.label} must be between ${tag.min} and ${tag.max}`);
  }
}

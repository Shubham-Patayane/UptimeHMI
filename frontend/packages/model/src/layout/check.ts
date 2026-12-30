import { idPattern } from "../layoutSchema.ts";

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value);

export function fields(value: unknown, keys: string[]): Record<string, unknown> {
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    Object.keys(value).length !== keys.length ||
    !keys.every((key) => Object.hasOwn(value, key))
  ) {
    throw new Error(`Expected fields: ${keys.join(", ")}`);
  }
  return value as Record<string, unknown>;
}

export function text(value: unknown, field: string, max: number): string {
  if (typeof value !== "string" || value.length > max || !value.trim() || /\p{Cc}/u.test(value)) {
    throw new Error(`${field} must contain 1–${max} printable characters`);
  }
  return value.trim();
}

export function uniqueId(value: unknown, seen: Set<string>): string {
  if (typeof value !== "string" || !idPattern.test(value) || seen.has(value)) {
    throw new Error("Invalid or duplicate ID");
  }
  seen.add(value);
  return value;
}

export function whole(value: unknown, min: number, max: number, message: string): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < min || value > max)
    throw new Error(message);
  return value;
}

export function coordinate(value: unknown): number {
  return whole(value, 0, 100, "Diagram positions must be whole numbers from 0 to 100");
}

export function pick<T extends string>(options: readonly T[], value: unknown, field: string): T {
  const found = options.find((o) => o === value);
  if (!found) throw new Error(`${field} must be ${options.join(", ")}`);
  return found;
}

export function pageTarget(value: unknown, message: string): string {
  if (typeof value !== "string" || (value !== "" && !idPattern.test(value)))
    throw new Error(message);
  return value;
}

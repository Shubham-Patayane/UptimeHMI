export type NumpadDigit = "0" | "1" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9";
export type NumpadKey = NumpadDigit | "." | "±" | "⌫" | "C";

export type NumpadValidation = { ok: true; value: number } | { ok: false; reason: string };

// Longer entries exceed float precision and overflow the display.
const MAX_LENGTH = 16;

export function applyNumpadKey(current: string, key: NumpadKey): string {
  const negative = current.startsWith("-");
  const body = negative ? current.slice(1) : current;
  const sign = negative ? "-" : "";
  switch (key) {
    case "C":
      return "";
    case "⌫": {
      const next = current.slice(0, -1);
      return next === "-" ? "" : next;
    }
    case "±":
      return negative ? body : `-${body}`;
    case ".":
      if (body.includes(".") || current.length >= MAX_LENGTH) return current;
      return `${sign}${body === "" ? "0" : body}.`;
    default:
      if (current.length >= MAX_LENGTH) return current;
      return body === "0" ? `${sign}${key}` : `${current}${key}`;
  }
}

export function validateNumpadValue(raw: string, min: number, max: number): NumpadValidation {
  const text = raw.trim();
  if (!/\d/.test(text)) return { ok: false, reason: "Enter a value" };
  const value = Number(text);
  if (!Number.isFinite(value)) return { ok: false, reason: "Not a valid number" };
  if (value < min) return { ok: false, reason: `Below minimum (${min})` };
  if (value > max) return { ok: false, reason: `Above maximum (${max})` };
  return { ok: true, value };
}

const KEYBOARD_KEYS: Record<string, NumpadKey> = {
  ".": ".",
  ",": ".",
  "-": "±",
  Backspace: "⌫",
  Delete: "C",
};

export function numpadKeyFromKeyboard(key: string): NumpadKey | undefined {
  return /^\d$/.test(key) ? (key as NumpadDigit) : KEYBOARD_KEYS[key];
}

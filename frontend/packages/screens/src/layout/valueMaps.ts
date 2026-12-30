export type ValueMapEntry = { value: number; text: string; color: string };
export type ValueMap = { id: string; name: string; entries: ValueMapEntry[] };

const storageKey = "uptime_hmi.valueMaps";

export const builtinValueMaps: ValueMap[] = [
  {
    id: "motor-state",
    name: "Motor state",
    entries: [
      { value: 0, text: "Stopped", color: "#64748b" },
      { value: 1, text: "Running", color: "#16a34a" },
      { value: 2, text: "Fault", color: "#dc2626" },
      { value: 3, text: "Starting", color: "#d97706" },
    ],
  },
  {
    id: "valve-state",
    name: "Valve state",
    entries: [
      { value: 0, text: "Closed", color: "#64748b" },
      { value: 50, text: "Throttling", color: "#2563eb" },
      { value: 100, text: "Open", color: "#16a34a" },
    ],
  },
  {
    id: "alarm-level",
    name: "Alarm level",
    entries: [
      { value: 0, text: "Normal", color: "#16a34a" },
      { value: 1, text: "Warning", color: "#d97706" },
      { value: 2, text: "Critical", color: "#dc2626" },
    ],
  },
];

// Exact match on the rounded value wins; otherwise entries act as lower thresholds, so a raw
// value below every entry has no match and one above the top entry takes the top entry.
export function lookupValueMap(
  maps: ValueMap[],
  id: string,
  raw: number,
): ValueMapEntry | undefined {
  const map = maps.find((m) => m.id === id);
  if (!map || !Number.isFinite(raw)) return undefined;
  const rounded = Math.round(raw);
  const exact = map.entries.find((e) => e.value === rounded);
  if (exact) return exact;
  let best: ValueMapEntry | undefined;
  for (const entry of map.entries)
    if (entry.value <= raw && (!best || entry.value > best.value)) best = entry;
  return best;
}

const isEntry = (e: unknown): e is ValueMapEntry =>
  !!e &&
  typeof e === "object" &&
  Number.isFinite((e as ValueMapEntry).value) &&
  typeof (e as ValueMapEntry).text === "string" &&
  typeof (e as ValueMapEntry).color === "string";

const isMap = (m: unknown): m is ValueMap =>
  !!m &&
  typeof m === "object" &&
  typeof (m as ValueMap).id === "string" &&
  typeof (m as ValueMap).name === "string" &&
  Array.isArray((m as ValueMap).entries) &&
  (m as ValueMap).entries.every(isEntry);

export function loadValueMaps(): ValueMap[] {
  try {
    const stored: unknown = JSON.parse(globalThis.localStorage?.getItem(storageKey) ?? "null");
    if (Array.isArray(stored) && stored.length && stored.every(isMap)) return stored;
  } catch {
    /* unreadable or corrupt storage falls back to the presets */
  }
  return structuredClone(builtinValueMaps);
}

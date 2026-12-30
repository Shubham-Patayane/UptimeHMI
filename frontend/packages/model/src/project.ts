import { parseAlarms, tankAlarms } from "./alarms.ts";
import { parseModbus } from "./modbus.ts";
import { emptySource, parseSource, type Mapping } from "./opc.ts";
import { parseProgram } from "./program.ts";
import type { Project, Preset } from "./protocol.ts";
import { parseReports } from "./reports.ts";
import { parseLayout } from "./screens.ts";
import { parseSharedTags, parseShares, sharedSignals } from "./sharedTags.ts";
import { tags, validateWrite, type Value } from "./tags.ts";
import { parseTakeover } from "./takeover.ts";
import { parseThemes } from "./themes.ts";
import { parseScripts, parseVirtualTags, virtualSignals } from "./virtual.ts";

// Matches backend SAVE_LIMIT: 32 pages of max SVG markup and image data, plus translations.
export const saveLimit = 32 * 1024 * 1024;

function name(value: unknown) {
  if (typeof value !== "string" || !value.trim() || value.length > 48 || /\p{Cc}/u.test(value)) {
    throw new Error("Names must contain 1–48 printable characters");
  }
  return value.trim();
}

// Presets saved before PLC values existed carry only the simulator's target and speed.
function parsePreset(preset: Preset, mappings: Mapping[]): Preset {
  if (!preset || typeof preset !== "object") throw new Error("Invalid preset");
  const label = name(preset.name);
  const simulated = preset.target !== undefined || preset.speed !== undefined;
  if (simulated) {
    validateWrite("target", preset.target);
    validateWrite("speed", preset.speed);
  }
  const raw: unknown = preset.values === undefined ? {} : preset.values;
  if (!raw || typeof raw !== "object" || Array.isArray(raw))
    throw new Error(`Preset ${label}: PLC values must be an object`);
  const values = Object.entries(raw).map(([id, value]): [string, Value] => {
    const mapping = mappings.find((m) => m.id === id);
    if (!mapping?.writable) throw new Error(`Preset ${label}: ${id} is not a writable PLC tag`);
    if (typeof value !== mapping.type || (typeof value === "number" && !Number.isFinite(value))) {
      throw new Error(`Preset ${label}: expected ${mapping.type} for ${mapping.label}`);
    }
    if (typeof value === "number" && (value < mapping.min || value > mapping.max)) {
      throw new Error(
        `Preset ${label}: ${mapping.label} must be between ${mapping.min} and ${mapping.max}`,
      );
    }
    return [id, value as Value];
  });
  if (!simulated && !values.length)
    throw new Error(`Preset ${label} needs simulator settings or PLC values`);
  return {
    name: label,
    ...(simulated ? { target: preset.target, speed: preset.speed } : {}),
    ...(values.length ? { values: Object.fromEntries(values) } : {}),
  };
}

export function parseProject(
  input: Omit<Project, "alarms" | "reports" | "virtualTags" | "scripts"> &
    Partial<Pick<Project, "alarms" | "reports" | "virtualTags" | "scripts">>,
): Project {
  if (!input || !Array.isArray(input.recipes) || input.recipes.length > 32) {
    throw new Error("Expected a project with up to 32 presets");
  }
  const opc = parseSource(input.opc === undefined ? emptySource : input.opc);
  // Projects saved before Modbus existed omit the field and keep OPC UA only.
  const modbus = input.modbus === undefined ? undefined : parseModbus(input.modbus);
  const mapped = [...opc.tags, ...((modbus?.tags ?? []) as unknown as Mapping[])];
  const presets = input.recipes.map((preset) => parsePreset(preset, mapped));
  if (new Set(presets.map((r) => r.name.toLowerCase())).size !== presets.length) {
    throw new Error("Preset names must be unique");
  }
  // Projects that use no tag of another project omit the field.
  const sharedTags = parseSharedTags(input.sharedTags === undefined ? [] : input.sharedTags);
  const given = [...tags, ...mapped, ...sharedSignals(sharedTags)];
  // Projects saved before virtual tags and scripts existed have none.
  const virtualTags = parseVirtualTags(
    input.virtualTags === undefined ? [] : input.virtualTags,
    given,
  );
  const calculated = virtualSignals(virtualTags);
  const signals = [...given, ...calculated];
  const own = [...tags, ...mapped, ...calculated];
  const shares = parseShares(input.shares === undefined ? [] : input.shares, own);
  const scripts = parseScripts(input.scripts === undefined ? [] : input.scripts, signals);
  const layout = parseLayout(input.layout, signals);
  const alarms = parseAlarms(input.alarms === undefined ? tankAlarms : input.alarms, signals);
  // Projects saved before reports existed have none.
  const reports = parseReports(input.reports === undefined ? [] : input.reports, signals);
  // Projects without their own app themes stay as they were.
  const themes = parseThemes(input.themes === undefined ? [] : input.themes);
  const takeover = parseTakeover(input.takeover, opc.tags);
  const parsed = {
    name: name(input.name),
    layout,
    program: parseProgram(input.program, { mappings: mapped }),
    recipes: presets,
    opc,
    ...(modbus ? { modbus } : {}),
    ...(sharedTags.length ? { sharedTags } : {}),
    ...(shares.length ? { shares } : {}),
    alarms,
    reports,
    virtualTags,
    scripts,
    ...(takeover ? { takeover } : {}),
    ...(themes.length ? { themes } : {}),
  };
  // Leave room for the save command wrapper around the project JSON.
  if (new TextEncoder().encode(JSON.stringify(parsed)).length > saveLimit - 256) {
    throw new Error("Project is too large to save");
  }
  return parsed;
}

import { useEffect, useRef, useState } from "react";
import { Blocks, Puzzle, Search, Upload } from "lucide-react";
import type { Component, Kind } from "@uptimehmi/model/screens.ts";
import { cardOf } from "@uptimehmi/model/widgetCards.ts";
import { api } from "@uptimehmi/station-client/connection.ts";
import { Modal } from "@uptimehmi/screens/stage/Modal.tsx";
import { loadPlugins } from "@uptimehmi/screens/plugins/plugins.ts";
import { pluginCategory, type PluginManifest } from "@uptimehmi/screens/plugins/customWidgets.ts";
import { listWidgetGroups, type WidgetSpec } from "@uptimehmi/screens/widgets/registry.ts";

const descriptions: Partial<Record<string, string>> = {
  diagram: "Small process diagram of linked equipment.",
  tank: "Storage tank with a live fill level.",
  valve: "On/off valve that shows open or closed.",
  heater: "Heating element that glows when running.",
  blower: "Air blower that spins when running.",
  pump: "Pump symbol that shows running state.",
  pipe: "Draw a routed pipe between equipment.",
  silo: "Bulk material silo with a fill level.",
  vessel: "Process vessel or reactor with a level.",
  motor: "Electric motor with a running state.",
  mixer: "Agitator or mixer that turns when on.",
  compressor: "Gas compressor with a running state.",
  heatexchanger: "Heat exchanger between two flows.",
  filter: "Inline filter or strainer.",
  checkvalve: "One-way valve that blocks back-flow.",
  controlvalve: "Modulating valve showing its opening.",
  sensor: "Field instrument bubble with a reading.",
  label: "Static text or a heading.",
  rect: "Frame that groups an area of the screen.",
  gauge: "Dial gauge for an analog value.",
  bar: "Horizontal bar for a value in its range.",
  reading: "Large numeric readout with units.",
  indicator: "Lamp that lights for an on/off signal.",
  led: "Glowing pilot lamp for an on/off signal.",
  progress: "Progress bar with percent of the tag range.",
  slider: "Drag to write an analog value in its range.",
  alarm: "Alarm banner that flashes when active.",
  toggle: "Switch that writes an on/off value.",
  setpoint: "Slider and field to write a setpoint.",
  button: "Push button that writes a value.",
  dropdown: "Pick one of up to 16 named values to write.",
  segmented: "Row of buttons, one per named value to write.",
  stepper: "Minus and plus buttons that step a setpoint.",
  textinput: "Type a number and write it within the tag range.",
  preset: "Choose a preset and load it to the PLC.",
  trend: "Live line chart of recent values.",
  nav: "Button that opens another screen.",
  radial: "Donut gauge filled to the value’s share of its range.",
  camera: "Live MJPEG stream or refreshing camera snapshot.",
  svg: "Your own SVG drawing with elements bound to tags.",
  custom: "Sandboxed plugin installed on the station.",
};

const describe = (spec: WidgetSpec) =>
  cardOf(spec.kind)?.description ??
  descriptions[spec.kind] ??
  `Add a ${spec.label.toLowerCase()} to the screen.`;

/** "All", a built-in group, or a heading that an SDK widget added. */
type Category = string;

const describeComponent = (c: Component) =>
  `Faceplate · ${c.params.length} parameter${c.params.length === 1 ? "" : "s"} · ${c.width} × ${c.height}`;

export function AddWidgetModal({
  components = [],
  onPick,
  onPickPlugin,
  onPickComponent,
  onClose,
}: {
  components?: readonly Component[];
  onPick: (kind: Kind) => void;
  onPickPlugin?: (plugin: PluginManifest) => void;
  onPickComponent?: (id: string) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<Category>("All");
  const [plugins, setPlugins] = useState<PluginManifest[]>([]);
  const [installError, setInstallError] = useState("");
  const search = useRef<HTMLInputElement>(null);
  const groups = listWidgetGroups();
  const needle = query.trim().toLowerCase();
  const matches = groups
    .filter(({ group }) => category === "All" || group === category)
    .flatMap(({ items }) => items)
    .filter(
      (s) =>
        !needle ||
        [s.label, s.kind, s.group, describe(s)].some((text) => text.toLowerCase().includes(needle)),
    );
  const sdk =
    onPickPlugin && category !== "Components"
      ? plugins.filter(
          (plugin) =>
            (category === "All" || pluginCategory(plugin) === category) &&
            (!needle ||
              [plugin.title, plugin.id, plugin.description].some((text) =>
                text.toLowerCase().includes(needle),
              )),
        )
      : [];
  const parts =
    onPickComponent && (category === "All" || category === "Components")
      ? components.filter((c) => !needle || c.name.toLowerCase().includes(needle))
      : [];
  const categories: Category[] = [
    "All",
    ...new Set([...groups.map((g) => g.group), ...plugins.map(pluginCategory)]),
    ...(onPickComponent ? ["Components" as const] : []),
  ];
  const count = (c: Category) =>
    c === "Components"
      ? components.length
      : c === "All"
        ? groups.reduce((n, g) => n + g.items.length, 0) +
          plugins.length +
          (onPickComponent ? components.length : 0)
        : (groups.find((g) => g.group === c)?.items.length ?? 0) +
          plugins.filter((plugin) => pluginCategory(plugin) === c).length;

  useEffect(() => {
    let live = true;
    loadPlugins()
      .then((list) => {
        if (live) setPlugins(list);
      })
      .catch(() => {
        if (live) setPlugins([]);
      });
    return () => {
      live = false;
    };
  }, []);

  async function install(files: FileList | null) {
    if (!files?.length) return;
    setInstallError("");
    try {
      const payload: Record<string, string> = {};
      for (const file of files) payload[file.name] = await file.text();
      await api("custom-widgets", { files: payload });
      const list = await loadPlugins(true);
      setPlugins(list);
    } catch (error) {
      setInstallError((error as Error).message);
    }
  }

  useEffect(() => search.current?.focus(), []);

  return (
    <Modal
      title="Add widget"
      onClose={onClose}
      onContextMenu={(e) => e.preventDefault()}
      tools={
        <label className="sb-modal-search">
          <Search size={14} aria-hidden="true" />
          <input
            ref={search}
            type="search"
            placeholder="Search widgets"
            aria-label="Search widgets"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
      }
    >
      <div className="sb-modal-body">
        <nav className="sb-modal-rail" aria-label="Widget categories">
          {categories.map((c) => (
            <button
              key={c}
              type="button"
              aria-pressed={category === c}
              onClick={() => setCategory(c)}
            >
              {c}
              <small>{count(c)}</small>
            </button>
          ))}
        </nav>
        <div className="sb-modal-grid" role="group" aria-label="Widgets">
          {(category === "All" || category === "Custom") && onPickPlugin && (
            <label className="sb-modal-install">
              <Upload size={14} /> Install widget folder
              <input
                type="file"
                multiple
                accept=".json,.js,.ts,.tsx,application/json,text/javascript"
                onChange={(e) => {
                  void install(e.target.files);
                  e.target.value = "";
                }}
              />
              {installError && <small className="danger">{installError}</small>}
            </label>
          )}
          {!matches.length && !parts.length && !sdk.length && (
            <p className="sb-modal-empty">
              {category === "Components" && !needle
                ? "No components yet. Select widgets and choose Make component."
                : `No widgets match “${query.trim()}”.`}
            </p>
          )}
          {parts.map((c) => (
            <button
              key={`component:${c.id}`}
              type="button"
              className="sb-modal-card"
              onClick={() => {
                onPickComponent?.(c.id);
                onClose();
              }}
            >
              <span className="sb-modal-icon">
                <Puzzle size={20} />
              </span>
              <span className="sb-modal-text">
                <strong>{c.name}</strong>
                <small>{describeComponent(c)}</small>
              </span>
            </button>
          ))}
          {sdk.map((plugin) => {
            const Icon = plugin.native?.icon ?? Blocks;
            return (
              <button
                key={`plugin:${plugin.id}`}
                type="button"
                className="sb-modal-card"
                onClick={() => {
                  onPickPlugin?.(plugin);
                  onClose();
                }}
              >
                <span className="sb-modal-icon">
                  <Icon size={20} />
                </span>
                <span className="sb-modal-text">
                  <strong>{plugin.title}</strong>
                  <small>{plugin.description || plugin.id}</small>
                </span>
              </button>
            );
          })}
          {matches.map((spec) => (
            <button
              key={spec.kind}
              type="button"
              className="sb-modal-card"
              onClick={() => {
                onPick(spec.kind);
                onClose();
              }}
            >
              <span className="sb-modal-icon">
                <spec.icon size={20} />
              </span>
              <span className="sb-modal-text">
                <strong>{spec.label}</strong>
                <small>{describe(spec)}</small>
              </span>
            </button>
          ))}
        </div>
      </div>
    </Modal>
  );
}

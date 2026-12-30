import { Gauge } from "lucide-react";
import { defineWidget, field } from "@uptimehmi/widget-sdk";

export default defineWidget({
  id: "my-widget",
  title: "My widget",
  description: "Describe what it shows",
  category: "Custom",
  icon: Gauge,
  size: [200, 110],
  bind: "number",
  // Extra tags. Delete this if the widget shows one signal.
  slots: {
    target: { title: "Target", bind: "number" },
  },
  fields: {
    caption: field.text({ title: "Caption", fallback: "Level", bindable: true }),
    tone: field.choice({ title: "Tone", choices: ["ok", "warn", "alarm"], fallback: "ok" }),
  },
  Face: ({ props, tag, value, slots }) => {
    // Use the theme's colours, so the widget follows every theme.
    const colour = { ok: "var(--green)", warn: "var(--accent)", alarm: "var(--red)" }[props.tone];
    return (
      <div style={{ display: "grid", placeContent: "center", height: "100%", gap: 4 }}>
        <span style={{ color: "var(--muted)" }}>{props.caption}</span>
        <strong style={{ color: colour, fontSize: 24 }}>
          {typeof value === "number" ? value.toFixed(1) : "--"} {tag?.unit}
        </strong>
        <small>
          Target {slots.target.value?.toFixed(1) ?? "--"} {slots.target.tag?.unit}
        </small>
      </div>
    );
  },
});

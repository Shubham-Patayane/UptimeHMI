import { useEffect, useRef, useState } from "react";
import type { Sample } from "@uptimehmi/model/records.ts";
import type { Values } from "@uptimehmi/model/tags.ts";
import { api, stationBase } from "@uptimehmi/station-client/connection.ts";
import { Blocks } from "lucide-react";
import { pluginState, writeRequest } from "./customWidgets.ts";
import { usePlugins, type CustomWidgetProps } from "./plugins.ts";

const themeVars = ["text", "muted", "panel", "bg", "line", "accent", "green", "red"] as const;

function theme(): Record<string, string> {
  const css = getComputedStyle(document.documentElement);
  return Object.fromEntries(
    themeVars.map((name) => [name, css.getPropertyValue(`--${name}`).trim()]),
  );
}

// The plugin runs in an opaque-origin sandbox. It receives live state by postMessage and can only ask for writes,
// which go through the panel's normal write path, so roles, interlocks and the audit log still apply.
export function FramedWidget({ widget, tag, values, catalog, write }: CustomWidgetProps) {
  const frame = useRef<HTMLIFrameElement>(null);
  const { plugins, error } = usePlugins();
  const installed = plugins?.find((p) => p.id === widget.plugin);
  const undeclared = !!widget.plugin && !!installed && !installed.tags;
  const [snapshot, setSnapshot] = useState<Values>({});
  const live = useRef({ widget, tag, values, catalog, write, snapshot, undeclared });
  live.current = { widget, tag, values, catalog, write, snapshot, undeclared };

  function post(message: unknown) {
    frame.current?.contentWindow?.postMessage(message, "*");
  }
  function update() {
    const { widget: w, tag: t, values: v, snapshot: extra, undeclared: open } = live.current;
    post({
      type: "uptime_hmi:update",
      state: pluginState(w.label, w.props, t, open ? { ...extra, ...v } : v, theme()),
    });
  }

  useEffect(() => {
    if (!undeclared) {
      setSnapshot({});
      return;
    }
    let livePull = true;
    const pull = () =>
      api<Sample[]>("history")
        .then((rows) => {
          if (livePull && rows.length) setSnapshot(rows[rows.length - 1].values);
        })
        .catch(() => {
          /* The plugin still runs on the scoped page values. */
        });
    pull();
    const timer = setInterval(pull, 1000);
    return () => {
      livePull = false;
      clearInterval(timer);
    };
  }, [undeclared, widget.plugin]);

  useEffect(() => {
    function receive(event: MessageEvent) {
      if (!frame.current || event.source !== frame.current.contentWindow) return;
      if (event.data?.type === "uptime_hmi:ready") return update();
      const request = writeRequest(event.data, live.current.catalog);
      if (!request) return;
      const reply = (ok: boolean, message = "") =>
        post({ type: "uptime_hmi:written", id: request.id, ok, error: message });
      const send = live.current.write;
      if (!send) return reply(false, "Writes are not allowed here");
      send(request.tag, request.value).then(
        () => reply(true),
        (e: Error) => reply(false, e.message),
      );
    }
    addEventListener("message", receive);
    return () => removeEventListener("message", receive);
  }, []);

  useEffect(update, [widget.label, widget.props, tag, values, snapshot, undeclared]);

  if (!widget.plugin || (plugins && !installed) || error) {
    return (
      <div className="sb-image-empty">
        <Blocks size={28} aria-hidden="true" />
        <span>{widget.label}</span>
        <small>
          {error ||
            (widget.plugin ? `Plugin ${widget.plugin} is not installed` : "No plugin selected")}
        </small>
      </div>
    );
  }
  if (!installed) return <div className="sb-extra-empty">Loading…</div>;
  return (
    <iframe
      ref={frame}
      className="sb-custom-frame"
      title={widget.label}
      sandbox="allow-scripts"
      src={`${stationBase}/api/custom-widgets/${encodeURIComponent(widget.plugin)}/frame`}
    />
  );
}

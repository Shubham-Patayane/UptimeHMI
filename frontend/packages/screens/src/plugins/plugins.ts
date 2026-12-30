import { useEffect, useState } from "react";
import type { WidgetBinds } from "@uptimehmi/model/binds.ts";
import type { CustomProp } from "@uptimehmi/model/screens.ts";
import type { Tag, Value, Values } from "@uptimehmi/model/tags.ts";
import { api } from "@uptimehmi/station-client/connection.ts";
import { readyWidgets } from "@uptimehmi/widget-sdk";
import { mergeWidgets, type PluginManifest } from "./customWidgets.ts";

/** A widget from a pack or a plugin, as the layout keeps it. */
export type Custom = {
  id: string;
  label: string;
  tag: string;
  layer: string;
  x: number;
  y: number;
  w: number;
  h: number;
  kind: string;
  plugin: string;
  props: Record<string, CustomProp>;
  binds?: WidgetBinds;
};
export type Write = (id: string, value: Value) => Promise<void>;

export type CustomWidgetProps = {
  widget: Custom;
  tag?: Tag;
  values: Values;
  catalog: readonly Tag[];
  write?: Write;
};

let listing: Promise<PluginManifest[]> | null = null;

/** Every plugin of the station and every SDK widget. The list is read once and kept. */
export function loadPlugins(refresh = false): Promise<PluginManifest[]> {
  if (!listing || refresh) {
    listing = Promise.all([api<PluginManifest[]>("custom-widgets"), readyWidgets()]).then(
      ([installed, native]) => mergeWidgets(installed, native),
    );
    listing.catch(() => {
      listing = null;
    });
  }
  return listing;
}

/** The installed plugins, and a way to read the list again. */
export function usePlugins() {
  const [plugins, setPlugins] = useState<PluginManifest[] | null>(null);
  const [error, setError] = useState("");
  const [round, setRound] = useState(0);
  useEffect(() => {
    let live = true;
    loadPlugins(round > 0).then(
      (list) => {
        if (!live) return;
        setPlugins(list);
        setError("");
      },
      (e: Error) => live && setError(e.message),
    );
    return () => {
      live = false;
    };
  }, [round]);
  return { plugins, error, refresh: () => setRound((r) => r + 1) };
}

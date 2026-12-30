import { useEffect, useMemo, useState } from "react";
import type { Project, User } from "@uptimehmi/model/protocol.ts";
import { loadPlugins } from "@uptimehmi/screens/plugins/plugins.ts";
import { viewTags } from "../scope.ts";
import { restricted, type View } from "./views.ts";

type Options = {
  user: User | null | undefined;
  config: { project: Project; revision: string } | undefined;
  view: View;
  pageId: string;
  /** The designer's unsaved layout, so a widget shows live values before the first save. */
  draft: Project["layout"] | null;
  declare: (tags: readonly string[] | null) => void;
};

/**
 * Each view declares the tags it shows. Custom widgets stay on that list; a plugin that omitted
 * `tags` still receives a full value snapshot of its own.
 */
export function useLiveTags({ user, config, view, pageId, draft, declare }: Options) {
  const [pluginTags, setPluginTags] = useState<Record<string, readonly string[] | null>>({});
  const open = !!user && !!config;
  useEffect(() => {
    if (!open) return;
    let live = true;
    loadPlugins()
      .then((list) => {
        if (!live) return;
        setPluginTags(Object.fromEntries(list.map((plugin) => [plugin.id, plugin.tags ?? null])));
      })
      .catch(() => {
        if (live) setPluginTags({});
      });
    return () => {
      live = false;
    };
  }, [open, config?.revision]);
  const liveTags = useMemo(() => {
    if (!user || !config) return null;
    const shown = restricted(view, user) ? "screens" : view;
    const project =
      shown === "designer" && draft ? { ...config.project, layout: draft } : config.project;
    return viewTags(shown, project, pageId, (plugin) => pluginTags[plugin] ?? null);
  }, [user, config, view, pageId, pluginTags, draft]);
  useEffect(() => declare(liveTags), [declare, liveTags]);
  return liveTags;
}

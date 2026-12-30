import { Bell, Copy, ListOrdered, Network, Square, Trash2 } from "lucide-react";
import type { ManagedProject, ProjectAction } from "@uptimehmi/model/managed.ts";
import type { MenuItem } from "../../../components/ContextMenu.tsx";

type Options = {
  project: ManagedProject;
  disabled: boolean;
  act: (command: ProjectAction) => void;
  copyLink: () => void;
  /** Left out for accounts that may not delete projects. */
  onDelete?: () => void;
};

const open = (id: string, view: string) =>
  void window.open(`/projects/${id}/#${view}`, "_blank", "noreferrer");

/** What the ⋯ menu of a project offers. */
export function projectMenu({ project, disabled, act, copyLink, onDelete }: Options): MenuItem[] {
  const { id, name, state, sequence } = project;
  const running = state === "running";
  const items: MenuItem[] = [{ label: "Copy panel link", icon: Copy, run: copyLink }];
  if (running)
    items.push(
      { label: "PLC connection", icon: Network, run: () => open(id, "opc") },
      { label: "Alarms", icon: Bell, run: () => open(id, "alarms") },
      { label: "Sequences", icon: ListOrdered, run: () => open(id, "sequences") },
      "divider",
      {
        label: sequence ? "Stop (a sequence is running)" : "Stop project",
        icon: Square,
        danger: true,
        disabled: disabled || sequence,
        run: () => {
          const question = `Stop ${name}? All connected panels will go offline. Unsaved edits will be lost.`;
          if (confirm(question)) act({ action: "stop", id });
        },
      },
    );
  if (onDelete) {
    const idle = state === "stopped" || state === "error";
    if (!running) items.push("divider");
    items.push({
      label: idle ? "Delete project" : "Delete (stop it first)",
      icon: Trash2,
      danger: true,
      disabled: disabled || !idle,
      run: onDelete,
    });
  }
  return items;
}

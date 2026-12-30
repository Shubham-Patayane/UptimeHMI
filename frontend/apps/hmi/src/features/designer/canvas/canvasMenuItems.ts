import {
  BoxSelect,
  ClipboardPaste,
  Copy,
  CopyPlus,
  Pencil,
  Plus,
  Puzzle,
  Trash2,
  Waypoints,
} from "lucide-react";
import type { MenuItem } from "../../../components/ContextMenu.tsx";

type Options = {
  /** Whether a widget was right-clicked, not the empty canvas. */
  widget: boolean;
  full: boolean;
  empty: boolean;
  onAdd: () => void;
  onDraw: () => void;
  onSelectAll: () => void;
  duplicate: () => void;
  copy: () => void;
  paste?: () => void;
  remove: () => void;
  makeComponent?: () => void;
  editComponent?: () => void;
};

/** What the right-click menu of the canvas offers. */
export function canvasMenu({
  widget,
  full,
  empty,
  onAdd,
  onDraw,
  onSelectAll,
  duplicate,
  copy,
  paste,
  remove,
  makeComponent,
  editComponent,
}: Options): MenuItem[] {
  const addItem: MenuItem = {
    label: "Add widget…",
    icon: Plus,
    disabled: full,
    run: onAdd,
  };
  return widget
    ? [
        { label: "Duplicate", icon: CopyPlus, disabled: full, run: duplicate },
        { label: "Copy", icon: Copy, run: copy },
        ...(makeComponent ? [{ label: "Make component", icon: Puzzle, run: makeComponent }] : []),
        ...(editComponent ? [{ label: "Edit component", icon: Pencil, run: editComponent }] : []),
        { label: "Delete", icon: Trash2, danger: true, run: remove },
        "divider",
        addItem,
      ]
    : [
        addItem,
        { label: "Draw pipe", icon: Waypoints, disabled: full, run: onDraw },
        ...(paste ? [{ label: "Paste", icon: ClipboardPaste, run: paste }] : []),
        {
          label: "Select all",
          icon: BoxSelect,
          disabled: empty,
          run: onSelectAll,
        },
      ];
}

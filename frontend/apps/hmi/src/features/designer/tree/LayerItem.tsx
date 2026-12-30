import type { ReactNode } from "react";
import { Eye, EyeOff, Lock, LockOpen } from "lucide-react";
import type { Layer } from "@uptimehmi/model/screens.ts";

type Props = {
  layer: Layer;
  /** Widgets on the layer. */
  count: number;
  active: boolean;
  hidden: boolean;
  editing: boolean;
  onOpen: () => void;
  onToggleHidden: () => void;
  onToggleLock: () => void;
  /** The fields shown while the layer is edited. */
  children: ReactNode;
};

/** One layer in the tree: its name, and buttons to hide and lock it. */
export function LayerItem({
  layer,
  count,
  active,
  hidden,
  editing,
  onOpen,
  onToggleHidden,
  onToggleLock,
  children,
}: Props) {
  return (
    <div className="sb-tree-group" data-active={active}>
      <div className="sb-tree-row">
        <button
          className="sb-tree-name"
          data-nav
          data-active={active}
          aria-expanded={editing}
          title="Click to make active layer and edit it"
          onClick={onOpen}
        >
          <span className="sb-tree-dot" data-active={active} />
          <span className="sb-tree-label">{layer.name}</span>
          <span className="sb-tree-badge">{count}</span>
        </button>
        <button
          className="sb-tree-icon"
          aria-label={hidden ? "Show in designer" : "Hide in designer"}
          title="Show or hide while designing"
          aria-pressed={hidden}
          onClick={onToggleHidden}
        >
          {hidden ? <EyeOff size={13} /> : <Eye size={13} />}
        </button>
        <button
          className="sb-tree-icon"
          aria-label={layer.locked ? "Unlock layer" : "Lock layer"}
          title="Lock layer"
          aria-pressed={layer.locked}
          onClick={onToggleLock}
        >
          {layer.locked ? <Lock size={13} /> : <LockOpen size={13} />}
        </button>
      </div>

      {editing && children}
    </div>
  );
}

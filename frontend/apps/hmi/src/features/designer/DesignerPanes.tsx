import type { CSSProperties, ReactNode } from "react";
import { usePaneWidth } from "../../components/panes.ts";
import { Splitter } from "../../components/Splitter.tsx";
import { panes } from "./studio.ts";

/** A side pane is left out while it is closed. */
type Props = { tree: ReactNode; canvas: ReactNode; inspector: ReactNode };

/** The tree, the canvas and the properties side by side, with bars to resize them. */
export function DesignerPanes({ tree, canvas, inspector }: Props) {
  const [treeWidth, setTreeWidth] = usePaneWidth(panes.tree);
  const [inspectorWidth, setInspectorWidth] = usePaneWidth(panes.inspector);
  return (
    <div
      className={`sb-design${tree ? "" : " tree-collapsed"}${inspector ? "" : " insp-collapsed"}`}
      style={{ "--tree-w": `${treeWidth}px`, "--insp-w": `${inspectorWidth}px` } as CSSProperties}
    >
      {tree}
      {tree && (
        <Splitter
          label="Resize screen tree"
          pane={panes.tree}
          width={treeWidth}
          side="left"
          onChange={setTreeWidth}
        />
      )}
      {canvas}
      {inspector && (
        <Splitter
          label="Resize properties"
          pane={panes.inspector}
          width={inspectorWidth}
          side="right"
          onChange={setInspectorWidth}
        />
      )}
      {inspector}
    </div>
  );
}

import { ArrowLeft, PanelsTopLeft, Puzzle } from "lucide-react";
import type { Component, Layout } from "@uptimehmi/model/screens.ts";
import { countInstances } from "@uptimehmi/screens/layout/components.ts";

type Props = {
  layout: Layout;
  /** The component being edited; undefined means the template. */
  component: Component | undefined;
  pageName: string;
  onBack: () => void;
};

/** Says that the canvas shows a component or the template, and leads back to the page. */
export function EditedScope({ layout, component, pageName, onBack }: Props) {
  return (
    <p className="sb-row sb-scope" role="status">
      {component ? <Puzzle size={14} /> : <PanelsTopLeft size={14} />}
      <span>
        {component ? (
          <>
            Editing component <strong>{component.name}</strong> · changes update all{" "}
            {countInstances(layout, component.id)} instances
          </>
        ) : (
          <>Editing the template · changes update every page that shows it</>
        )}
      </span>
      <button onClick={onBack}>
        <ArrowLeft size={13} />
        Back to {pageName || "page"}
      </button>
    </p>
  );
}

import { ArrowLeft, ArrowRight, Copy, House, Trash2 } from "lucide-react";
import { InspectorSection } from "./InspectorSection.tsx";
import type { InspectorScope } from "./scope.ts";

/** Moves, copies or removes the page. */
export function PageActions({ scope }: { scope: InspectorScope }) {
  const { pages, pageIndex, pageLimit, movePage, addPage, removePage } = scope;
  return (
    <InspectorSection title="Page actions">
      <div className="sb-width">
        <button disabled={!pageIndex} onClick={() => movePage(pageIndex - 1)}>
          <ArrowLeft size={14} />
          Earlier
        </button>
        <button disabled={pageIndex === pages.length - 1} onClick={() => movePage(pageIndex + 2)}>
          Later
          <ArrowRight size={14} />
        </button>
      </div>
      <button disabled={!pageIndex} onClick={() => movePage(0)}>
        <House size={15} />
        {!pageIndex ? "Startup page" : "Make startup page"}
      </button>
      <small>The startup page is also the Overview.</small>
      <button disabled={pageLimit} onClick={() => addPage(true)}>
        <Copy size={15} />
        Duplicate page
      </button>
      <button className="sb-remove" disabled={pages.length === 1} onClick={removePage}>
        <Trash2 size={15} />
        Remove page
      </button>
    </InspectorSection>
  );
}

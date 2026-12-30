import {
  Check,
  Eye,
  House,
  Languages,
  Minus,
  MonitorPlay,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Pencil,
  Plus,
  Redo2,
  RotateCcw,
  Save,
  Undo2,
} from "lucide-react";
import type { Page } from "@uptimehmi/model/screens.ts";
import logo from "../../brand/uptimehmi-icon-small.svg";
import { IssuesMenu } from "./IssuesMenu.tsx";
import type { PreviewDevice } from "./previewDevices.ts";
import { DevicePreview } from "./SizeButtons.tsx";
import { stepZoom, zoomSteps, type Issue } from "./studio.ts";
import { WindowButton } from "./WindowButton.tsx";

export type DesignerScope = "page" | "template" | `component:${string}`;

export function DesignerToolbar({
  ownWindow,
  popOut,
  preview,
  treeOpen,
  setTreeOpen,
  pages,
  editing,
  page,
  openScope,
  pageLimit,
  addPage,
  zoom,
  scale,
  setZoom,
  translating,
  setPreview,
  setTranslating,
  device,
  setDevice,
  draft,
  restore,
  issues,
  goToIssue,
  issuePlace,
  dirty,
  saving,
  reset,
  online,
  conflict,
  save,
  inspectorOpen,
  setInspectorOpen,
}: {
  ownWindow: boolean;
  popOut: () => void;
  preview: boolean;
  treeOpen: boolean;
  setTreeOpen: (next: boolean | ((open: boolean) => boolean)) => void;
  pages: Page[];
  editing: DesignerScope;
  page: Page;
  openScope: (next: DesignerScope, id?: string) => void;
  pageLimit: boolean;
  addPage: (copy: boolean) => void;
  zoom: number;
  scale: number;
  setZoom: (next: number) => void;
  translating: boolean;
  setPreview: (next: boolean) => void;
  setTranslating: (next: boolean) => void;
  device: PreviewDevice;
  setDevice: (next: PreviewDevice) => void;
  draft: { past: unknown[]; future: unknown[] } | null;
  restore: (direction: "undo" | "redo") => void;
  issues: Issue[];
  goToIssue: (issue: Issue) => void;
  issuePlace: (issue: Issue) => string;
  dirty: boolean;
  saving: boolean;
  reset: () => void;
  online: boolean;
  conflict: boolean;
  save: () => void;
  inspectorOpen: boolean;
  setInspectorOpen: (next: boolean | ((open: boolean) => boolean)) => void;
}) {
  return (
    <div className="sb-toolbar">
      {ownWindow && <img className="sb-brand" src={logo} alt="UptimeHMI" />}
      {!preview && (
        <button
          className="sb-bar-icon"
          aria-label={treeOpen ? "Hide screen tree" : "Show screen tree"}
          title={treeOpen ? "Hide screen tree" : "Show screen tree"}
          onClick={() => setTreeOpen((o) => !o)}
        >
          {treeOpen ? <PanelLeftClose size={16} /> : <PanelLeftOpen size={16} />}
        </button>
      )}
      <div className="sb-row sb-tabs">
        <div className="sb-pages" role="group" aria-label="Screen pages">
          {pages.map((p) => (
            <button
              key={p.id}
              aria-pressed={editing === "page" && p === page}
              onClick={() => openScope("page", p.id)}
            >
              {p === pages[0] && <House size={13} aria-label="Startup page" />}
              {p.name || "Untitled"}
            </button>
          ))}
        </div>
        {!preview && (
          <button
            className="sb-bar-icon"
            title={pageLimit ? "Page limit reached" : "Add page"}
            aria-label="Add page"
            disabled={pageLimit}
            onClick={() => addPage(false)}
          >
            <Plus size={15} />
          </button>
        )}
      </div>
      {!preview && (
        <div className="sb-bar-group">
          <div className="sb-seg" role="group" aria-label="Zoom">
            <button
              aria-label="Zoom out"
              title="Zoom out (Ctrl+−)"
              disabled={zoom > 0 && zoom <= zoomSteps[0]}
              onClick={() => setZoom(stepZoom(scale, -1))}
            >
              <Minus size={14} />
            </button>
            <button
              className="sb-zoom"
              title="Actual size"
              aria-label={`Zoom ${Math.round(scale * 100)}%, set to 100%`}
              onClick={() => setZoom(1)}
            >
              {Math.round(scale * 100)}%
            </button>
            <button
              aria-label="Zoom in"
              title="Zoom in (Ctrl+=)"
              disabled={zoom >= zoomSteps.at(-1)!}
              onClick={() => setZoom(stepZoom(scale, 1))}
            >
              <Plus size={14} />
            </button>
            <button aria-pressed={!zoom} title="Fit to window (Ctrl+0)" onClick={() => setZoom(0)}>
              Fit
            </button>
          </div>
        </div>
      )}
      <div className="sb-bar-group">
        <div className="sb-seg" role="group" aria-label="Mode">
          <button
            aria-pressed={!preview && !translating}
            onClick={() => {
              setPreview(false);
              setTranslating(false);
            }}
          >
            <Pencil size={13} />
            Edit
          </button>
          <button
            aria-pressed={preview && !translating}
            onClick={() => {
              setPreview(true);
              setTranslating(false);
            }}
          >
            <Eye size={13} />
            Preview
          </button>
          <button aria-pressed={translating} onClick={() => setTranslating(true)}>
            <Languages size={13} />
            Translations
          </button>
        </div>
        {!translating && (
          <DevicePreview
            device={preview ? device : "desktop"}
            onChange={(d) => {
              setDevice(d);
              if (d !== "desktop") setPreview(true);
            }}
          />
        )}
        {!preview && (
          <div className="sb-seg" role="group" aria-label="History">
            <button
              aria-label="Undo"
              title="Undo (Ctrl+Z)"
              disabled={!draft?.past.length}
              onClick={() => restore("undo")}
            >
              <Undo2 size={14} />
            </button>
            <button
              aria-label="Redo"
              title="Redo (Ctrl+Y)"
              disabled={!draft?.future.length}
              onClick={() => restore("redo")}
            >
              <Redo2 size={14} />
            </button>
          </div>
        )}
      </div>
      <div className="sb-bar-group sb-bar-end">
        <span className="sb-row sb-save-state" data-dirty={dirty} role="status">
          {!dirty && <Check size={13} />}
          {saving ? "Saving…" : dirty ? "Unsaved" : "Saved"}
        </span>
        {dirty && (
          <button
            className="sb-bar-icon"
            title="Discard changes"
            aria-label="Discard changes"
            onClick={() => {
              if (
                window.confirm("Discard all unsaved screen edits and reload the published layout?")
              )
                reset();
            }}
          >
            <RotateCcw size={15} />
          </button>
        )}
        <WindowButton ownWindow={ownWindow} dirty={dirty} onPopOut={popOut} />
        <a
          className="btn"
          href="#runtime"
          target="_blank"
          rel="noreferrer"
          title="Open full-screen operator view in a new tab"
        >
          <MonitorPlay />
          Operator view
        </a>
        <IssuesMenu issues={issues} placeOf={issuePlace} onOpen={goToIssue} />
        <button
          className="btn primary"
          title="Publish to all panels (Ctrl+S)"
          disabled={!dirty || conflict || !online}
          onClick={save}
        >
          <Save />
          Save
        </button>
        {!preview && (
          <button
            className="sb-bar-icon"
            aria-label={inspectorOpen ? "Hide properties" : "Show properties"}
            title={inspectorOpen ? "Hide properties" : "Show properties"}
            onClick={() => setInspectorOpen((o) => !o)}
          >
            {inspectorOpen ? <PanelRightClose size={16} /> : <PanelRightOpen size={16} />}
          </button>
        )}
      </div>
    </div>
  );
}

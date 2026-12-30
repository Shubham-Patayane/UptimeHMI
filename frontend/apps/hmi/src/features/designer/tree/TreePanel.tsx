import { useState } from "react";
import {
  AppWindow,
  FileText,
  House,
  Layers,
  PanelsTopLeft,
  Pencil,
  Plus,
  Puzzle,
  Shapes,
  TriangleAlert,
} from "lucide-react";
import {
  limits,
  type Component,
  type Layer,
  type Page,
  type Template,
} from "@uptimehmi/model/screens.ts";
import type { Tag } from "@uptimehmi/model/tags.ts";
import { newId } from "@uptimehmi/model/newId.ts";
import { insertAt } from "@uptimehmi/screens/layout/design.ts";
import { icons } from "@uptimehmi/screens/widgets/registry.ts";
import { LayerFields } from "./LayerFields.tsx";
import { LayerItem } from "./LayerItem.tsx";
import { TreeItem } from "./TreeItem.tsx";
import { roam } from "./treeKeys.ts";
import { TreeSearch } from "./TreeSearch.tsx";
import { TreeSection } from "./TreeSection.tsx";

type Props = {
  pages: Page[];
  // What the canvas edits: a page, a component definition or the template.
  page: Page;
  components: Component[];
  template: Template | null;
  // Ids of pages that some link or button opens as a pop-up dialog.
  dialogs: readonly string[];
  editing: string;
  catalog: Tag[];
  selectedIds: ReadonlySet<string>;
  // Widgets on this surface the shared validator rejects.
  flagged: ReadonlySet<string>;
  activeLayer: string;
  hidden: ReadonlySet<string>;
  onSelectPage: (id: string) => void;
  onAddPage: () => void;
  onOpenComponent: (id: string) => void;
  onAddComponent: () => void;
  onOpenTemplate: () => void;
  onCreateTemplate: () => void;
  onSelectWidget: (id: string, toggle: boolean) => void;
  onActiveLayer: (id: string) => void;
  onToggleHidden: (id: string) => void;
  onChangeLayers: (
    patch: Pick<Page, "layers"> & Partial<Pick<Page, "widgets">>,
    typing?: boolean,
  ) => void;
};

/** The panel at the left of the designer: pages, components, layers and widgets. */
export function TreePanel({
  pages,
  page,
  components,
  template,
  dialogs,
  editing,
  catalog,
  selectedIds,
  flagged,
  activeLayer,
  hidden,
  onSelectPage,
  onAddPage,
  onOpenComponent,
  onAddComponent,
  onOpenTemplate,
  onCreateTemplate,
  onSelectWidget,
  onActiveLayer,
  onToggleHidden,
  onChangeLayers,
}: Props) {
  const [query, setQuery] = useState("");
  const [closed, setClosed] = useState<ReadonlySet<string>>(new Set());
  const [editingLayer, setEditingLayer] = useState<string | null>(null);

  const { layers } = page;
  const rows = [...layers].reverse();
  const switches = catalog.filter((t) => t.type === "boolean");
  const q = query.trim().toLowerCase();
  const pageLimit = pages.length >= limits.pages;
  const hits = (text: string) => !q || text.toLowerCase().includes(q);

  const isOpen = (id: string) => !closed.has(id) || !!q;
  const toggle = (id: string) =>
    setClosed((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  const setLayer = (layer: Layer, patch: Partial<Layer>, typed = false) =>
    onChangeLayers({ layers: layers.map((l) => (l === layer ? { ...l, ...patch } : l)) }, typed);

  function addLayer() {
    let n = layers.length + 1;
    while (layers.some((l) => l.name.toLowerCase() === `layer ${n}`)) n++;
    const layer = { id: newId(), name: `Layer ${n}`, tag: "", locked: false };
    onChangeLayers({ layers: [...layers, layer] });
    onActiveLayer(layer.id);
    setEditingLayer(layer.id);
  }

  function removeLayer(layer: Layer) {
    const rest = layers.filter((l) => l !== layer);
    const used = page.widgets.filter((w) => w.layer === layer.id).length;
    if (
      used &&
      !window.confirm(
        `Move ${used} widget${used === 1 ? "" : "s"} from “${layer.name}” to “${rest[0].name}”?`,
      )
    )
      return;
    onChangeLayers({
      layers: rest,
      widgets: page.widgets.map((w) => (w.layer === layer.id ? { ...w, layer: rest[0].id } : w)),
    });
    if (activeLayer === layer.id) onActiveLayer(rest[0].id);
    if (editingLayer === layer.id) setEditingLayer(null);
  }

  const matchedPages = pages.filter((p) => hits(p.name));
  const matchedParts = components.filter((c) => hits(c.name));
  const dialogPages = pages.filter((p) => dialogs.includes(p.id) && hits(p.name));
  const matchedLayers = rows.filter((l) => hits(l.name));
  const widgetMatch = (w: Page["widgets"][number]) => hits(w.label) || hits(w.kind);
  const widgetCount = page.widgets.filter(widgetMatch).length;
  const pageItem = (p: Page) => (
    <TreeItem
      key={p.id}
      icon={p === pages[0] ? House : FileText}
      iconLabel={p === pages[0] ? "Startup page" : undefined}
      label={p.name || "Untitled"}
      count={p.widgets.length}
      selected={editing === "page" && p === page}
      onClick={() => onSelectPage(p.id)}
    />
  );

  return (
    <aside className="sb-tree" aria-label="Screen tree">
      <TreeSearch query={query} onChange={setQuery} />

      <div className="sb-tree-body" onKeyDown={roam}>
        <TreeSection
          title="Template"
          icon={PanelsTopLeft}
          count={template ? 1 : 0}
          open={isOpen("template")}
          onToggle={() => toggle("template")}
          action={
            template
              ? { label: "Edit template", icon: Pencil, run: onOpenTemplate }
              : {
                  label: "Create template",
                  title: "Create template from header preset",
                  icon: Plus,
                  run: onCreateTemplate,
                }
          }
        >
          {template ? (
            hits("template header footer") && (
              <TreeItem
                icon={PanelsTopLeft}
                label="Header & footer"
                count={template.widgets.length}
                selected={editing === "template"}
                onClick={onOpenTemplate}
                title="Shared header, sidebars and footer drawn beneath every page"
              />
            )
          ) : (
            <small className="sb-tree-note">No shared header or footer yet.</small>
          )}
        </TreeSection>

        <TreeSection
          title="Pages"
          icon={FileText}
          count={pages.length}
          open={isOpen("pages")}
          onToggle={() => toggle("pages")}
          action={{
            label: "Add page",
            title: pageLimit ? "Page limit reached" : "Add page",
            icon: Plus,
            run: onAddPage,
            disabled: pageLimit,
          }}
        >
          {matchedPages.map(pageItem)}
        </TreeSection>

        <TreeSection
          title="Components"
          icon={Puzzle}
          count={components.length}
          open={isOpen("components")}
          onToggle={() => toggle("components")}
          action={{
            label: "New component",
            icon: Plus,
            run: onAddComponent,
            disabled: components.length >= limits.components,
            title:
              components.length >= limits.components ? "Component limit reached" : "New component",
          }}
        >
          {!components.length && (
            <small className="sb-tree-note">Select widgets and choose Make component.</small>
          )}
          {matchedParts.map((c) => (
            <TreeItem
              key={c.id}
              icon={Puzzle}
              label={c.name}
              count={c.widgets.length}
              selected={editing === `component:${c.id}`}
              onClick={() => onOpenComponent(c.id)}
              title={`${c.params.length} parameters · ${c.width} × ${c.height}`}
            />
          ))}
        </TreeSection>

        {!!dialogs.length && (
          <TreeSection
            title="Dialogs"
            icon={AppWindow}
            count={dialogs.length}
            open={isOpen("dialogs")}
            onToggle={() => toggle("dialogs")}
          >
            {dialogPages.map(pageItem)}
          </TreeSection>
        )}

        <TreeSection
          title="Layers"
          icon={Layers}
          count={layers.length}
          open={isOpen("layers")}
          onToggle={() => toggle("layers")}
          action={{
            label: "Add layer",
            icon: Plus,
            run: addLayer,
            disabled: layers.length >= limits.layers,
          }}
        >
          {matchedLayers.map((layer) => {
            const isEditing = editingLayer === layer.id;
            return (
              <LayerItem
                key={layer.id}
                layer={layer}
                count={page.widgets.filter((w) => w.layer === layer.id).length}
                active={layer.id === activeLayer}
                hidden={hidden.has(layer.id)}
                editing={isEditing}
                onOpen={() => {
                  onActiveLayer(layer.id);
                  setEditingLayer(isEditing ? null : layer.id);
                }}
                onToggleHidden={() => onToggleHidden(layer.id)}
                onToggleLock={() => setLayer(layer, { locked: !layer.locked })}
              >
                <LayerFields
                  layer={layer}
                  index={layers.indexOf(layer)}
                  count={layers.length}
                  switches={switches}
                  onChange={(patch, typed) => setLayer(layer, patch, typed)}
                  onMove={(gap) => onChangeLayers({ layers: insertAt(layers, layer, gap) })}
                  onRemove={() => removeLayer(layer)}
                />
              </LayerItem>
            );
          })}
        </TreeSection>

        <TreeSection
          title="Widgets"
          icon={Shapes}
          count={page.widgets.length}
          open={isOpen("widgets")}
          onToggle={() => toggle("widgets")}
        >
          {!page.widgets.length && (
            <small className="sb-tree-note">Right-click the canvas or use Add widget.</small>
          )}
          {!!page.widgets.length && !widgetCount && (
            <small className="sb-tree-note">No widgets match.</small>
          )}
          {rows.map((layer) => {
            const items = page.widgets.filter((w) => w.layer === layer.id && widgetMatch(w));
            if (!items.length) return null;
            return (
              <div key={layer.id} className="sb-tree-children" data-hidden={hidden.has(layer.id)}>
                {layers.length > 1 && <span className="sb-tree-caption">{layer.name}</span>}
                {items.map((w) => (
                  <TreeItem
                    key={w.id}
                    className="sb-tree-widget"
                    icon={icons[w.kind]}
                    label={w.label || w.kind}
                    selected={selectedIds.has(w.id)}
                    onClick={(e) => {
                      onSelectWidget(w.id, e.shiftKey || e.ctrlKey || e.metaKey);
                      onActiveLayer(layer.id);
                    }}
                  >
                    {flagged.has(w.id) && (
                      <TriangleAlert
                        size={13}
                        className="sb-tree-flag"
                        aria-label="Has a validation issue"
                      />
                    )}
                  </TreeItem>
                ))}
              </div>
            );
          })}
        </TreeSection>
      </div>
    </aside>
  );
}

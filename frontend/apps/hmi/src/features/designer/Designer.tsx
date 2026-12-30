import {
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { limits, paramTag, type Layout, type Page, type Widget } from "@uptimehmi/model/screens.ts";
import { tags } from "@uptimehmi/model/tags.ts";
import { screenTranslator } from "@uptimehmi/model/translations.ts";
import { reaches } from "@uptimehmi/screens/layout/components.ts";
import { ScreenText, useScreenLang } from "@uptimehmi/screens/layout/translations.ts";
import { screenFontVars } from "@uptimehmi/screens/layout/variants.ts";
import { TemplateLayer } from "@uptimehmi/screens/stage/Canvas.tsx";
import type { RenderScope, ScreenEnv } from "@uptimehmi/screens/stage/draw.tsx";
import { icons } from "@uptimehmi/screens/widgets/registry.ts";
import { CanvasEditor } from "./canvas/CanvasEditor.tsx";
import { editedPart, editedSurface, withSurfaceLayout } from "./designerDraft.ts";
import { designerKeyDown } from "./designerKeys.ts";
import { DesignerNotices } from "./DesignerNotices.tsx";
import { DesignerPanes } from "./DesignerPanes.tsx";
import { selectionOf, toggled } from "./designerSelection.ts";
import { leaveDesignerWindow, openDesignerWindow } from "./designerWindow.ts";
import { DesignerToolbar, type DesignerScope } from "./DesignerToolbar.tsx";
import { EditedScope } from "./EditedScope.tsx";
import { EditorNotice } from "./EditorNotice.tsx";
import { readImage } from "./imageUpload.ts";
import type { AlarmRules } from "./inspector/AlarmsSection.tsx";
import { DesignerInspector } from "./inspector/DesignerInspector.tsx";
import { issuePlace } from "./issuePlace.ts";
import { pageEdits } from "./pageEdits.ts";
import type { PreviewDevice } from "./previewDevices.ts";
import { Preview } from "./Preview.tsx";
import { dialogTargets, flaggedWidgets, layoutIssues, stepZoom, type Issue } from "./studio.ts";
import { TranslationsPanel } from "./TranslationsPanel.tsx";
import { TreePanel } from "./tree/TreePanel.tsx";
import { useDesignerHistory } from "./useDesignerHistory.ts";
import { useLeaveWarning } from "./useLeaveWarning.ts";
import { usePageTabInView } from "./usePageTabInView.ts";
import { widgetEdits, type Clipboard } from "./widgetEdits.ts";
import { useView } from "./canvas/useView.ts";
import "./designer.css";

type Props = {
  layout: Layout;
  /** The readings, history and alarms of the station at this moment. */
  live: ScreenEnv;
  alarmRules: AlarmRules;
  pageId: string;
  setPageId: (id: string) => void;
  visible: boolean;
  /** The designer has the browser window to itself. */
  ownWindow?: boolean;
  online: boolean;
  onSave: (layout: Layout) => Promise<void>;
  /** Reports the unsaved layout, or null when there is none, so its tags stream before it is saved. */
  onDraft: (layout: Layout | null) => void;
  render: (widget: Widget, scope: RenderScope) => ReactNode;
};

// The canvas edits a page, one component definition or the shared template.
type Scope = DesignerScope;

/** The screen designer: the draft of the layout, its history and the panes that edit it. */
export function Designer({
  layout,
  live,
  alarmRules,
  pageId,
  setPageId,
  visible,
  ownWindow = false,
  online,
  onSave,
  onDraft,
  render,
}: Props) {
  const { source, values } = live;
  // Asked again after signing in or reloading.
  const [accepted, setAccepted] = useState(false);
  const clipboard = useRef<Clipboard>({ widgets: [], from: { width: 0, height: 0 } });
  const [preview, setPreview] = useState(false);
  const [device, setDevice] = useState<PreviewDevice>("desktop");
  const [translating, setTranslating] = useState(false);
  const [treeOpen, setTreeOpen] = useState(true);
  const [inspectorOpen, setInspectorOpen] = useState(true);
  const { view, zoom, setZoom } = useView();
  const [scale, setScale] = useState(1);
  const [uploadError, setUploadError] = useState("");
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set());
  const [activeLayer, setActiveLayer] = useState("");
  const [scope, setScope] = useState<Scope>("page");
  const [prefix, setPrefix] = useState("");
  const root = useRef<HTMLFieldSetElement>(null);
  const published = [...tags, ...source.tags];
  const {
    dirty,
    conflict,
    draft,
    current,
    page,
    selection,
    group,
    saving,
    error,
    notice,
    setNotice,
    focusPage,
    pick,
    change,
    restore,
    reset,
    save,
    endTyping,
  } = useDesignerHistory({ layout, published, pageId, setPageId, online, onSave });
  const { pages, components, template } = current;
  const { component, editedTemplate, editing } = editedPart(scope, current);
  const reflowPage = page.scaling === "reflow";
  const surface = editedSurface(page, component, editedTemplate);
  const { widgets } = surface;
  const params = component?.params.map(paramTag) ?? [];
  const catalog = [...published, ...params];
  const { index, selected, chosen, editable, binding, pageButton } = selectionOf({
    surface,
    selection,
    group,
    hidden,
    catalog,
  });
  const chosenIds = new Set(chosen.map((w) => w.id));
  const multi = chosen.length > 1;
  const layer = surface.layers.find((l) => l.id === activeLayer) ?? surface.layers.at(-1)!;
  const definition =
    selected?.kind === "component"
      ? components.find((c) => c.id === selected.component)
      : undefined;
  // Inside a component, only components that do not already show it may be placed.
  const placeable = component
    ? components.filter((c) => !reaches(components, c.id, component.id))
    : components;
  const scopeRender = (widget: Widget) =>
    render(widget, { layout: current, current: page.id, params });

  useLeaveWarning(dirty);

  usePageTabInView(root, page.id, visible);

  // Validation runs on a deferred copy so typing in the inspector stays responsive.
  const checked = useDeferredValue(current);
  useEffect(() => onDraft(dirty ? checked : null), [onDraft, dirty, checked]);
  const issues = useMemo(
    () => (visible ? layoutIssues(checked, [...tags, ...source.tags]) : []),
    [visible, checked, source.tags],
  );
  const dialogs = useMemo(() => dialogTargets(current), [current]);
  // The canvas previews the draft's translations, not the published ones.
  const lang = useScreenLang();
  const screenText = useMemo(
    () => ({ lang, tr: screenTranslator(current.translations, lang) }),
    [current.translations, lang],
  );

  if (!visible) return null;

  function openSurface(next: Scope) {
    setScope(next);
    if (next !== "page") setActiveLayer("");
  }

  function openScope(next: Scope, id = page.id) {
    setScope(next);
    setActiveLayer("");
    setNotice("");
    // Stay on the tab that is open: the widget one or the page one.
    focusPage(id, selected ? null : "");
  }

  function popOut() {
    // One editor at a time: this window goes back to the screens, where each save shows.
    if (openDesignerWindow(page.id)) location.hash = "screens";
    else
      setNotice(
        "No new window opened here. Allow pop-ups for this address, or look for the designer in your web browser.",
      );
  }

  function goToIssue(issue: Issue) {
    const { scope } = issue;
    if (scope === "layout") return;
    const next: Scope = scope.startsWith("page:") ? "page" : (scope as Scope);
    setScope(next);
    setActiveLayer("");
    setNotice("");
    setPreview(false);
    focusPage(next === "page" ? scope.slice("page:".length) : page.id, issue.widget ?? "");
  }

  function withSurface(patch: Partial<Page>): Layout {
    return withSurfaceLayout({ current, surface, patch, component, editedTemplate, page });
  }

  function updatePage(
    patch: Partial<Page>,
    id = selection,
    typing = false,
    ids?: readonly string[],
  ) {
    change(withSurface(patch), page.id, id, typing, ids);
  }

  function updateWidget(next: Widget, typing = false) {
    updatePage({ widgets: widgets.map((w) => (w === selected ? next : w)) }, next.id, typing);
  }

  function uploadImage(file: File | undefined, widget: Extract<Widget, { kind: "image" }>) {
    if (!file) return;
    readImage(
      file,
      (src) => {
        setUploadError("");
        updateWidget({ ...widget, src });
      },
      setUploadError,
    );
  }

  const { addPage, removePage, movePage, resizeScreen, ...componentEdits } = pageEdits({
    current,
    page,
    surface,
    component,
    change,
    updatePage,
    openSurface,
  });
  const { addComponent, createTemplate } = componentEdits;
  const { duplicate, removeWidget, arrange, makeFromSelection, setLayerOf, ...canvasEdits } =
    widgetEdits({
      current,
      page,
      surface,
      selected,
      chosen,
      editable,
      source,
      catalog,
      placeable,
      layer: layer.id,
      hidden,
      clipboard,
      change,
      withSurface,
      updatePage,
      setNotice,
    });

  const Icon = selected && icons[selected.kind];
  const pageIndex = pages.indexOf(page);
  const pageLimit = pages.length >= limits.pages;
  const pageRender = (widget: Widget) => render(widget, { layout: current, current: page.id });
  const underlay = editing === "page" && page.useTemplate && template && (
    <TemplateLayer template={template} page={page} values={values} render={pageRender} allLayers />
  );
  return (
    <ScreenText.Provider value={screenText}>
      <fieldset
        ref={root}
        className="sb-screens sb-studio"
        style={screenFontVars(current) as CSSProperties}
        disabled={saving}
        aria-label="Screen designer"
        onBlur={endTyping}
        onKeyDown={(e) =>
          designerKeyDown(e, {
            save: () => void save(),
            restore,
            zoom: preview ? undefined : (step) => setZoom(step ? stepZoom(scale, step) : 0),
          })
        }
      >
        <DesignerToolbar
          ownWindow={ownWindow}
          popOut={popOut}
          preview={preview}
          treeOpen={treeOpen}
          setTreeOpen={setTreeOpen}
          pages={pages}
          editing={editing}
          page={page}
          openScope={openScope}
          pageLimit={pageLimit}
          addPage={addPage}
          zoom={zoom}
          scale={scale}
          setZoom={setZoom}
          translating={translating}
          setPreview={setPreview}
          setTranslating={setTranslating}
          device={device}
          setDevice={setDevice}
          draft={draft}
          restore={restore}
          issues={issues}
          goToIssue={goToIssue}
          issuePlace={(issue) => issuePlace(issue, current)}
          dirty={dirty}
          saving={saving}
          reset={reset}
          online={online}
          conflict={conflict}
          save={save}
          inspectorOpen={inspectorOpen}
          setInspectorOpen={setInspectorOpen}
        />
        {!accepted && (
          <EditorNotice
            onAccept={() => setAccepted(true)}
            onBack={() => {
              if (ownWindow) leaveDesignerWindow();
              else location.hash = "screens";
            }}
          />
        )}
        <DesignerNotices conflict={conflict && !saving} error={error} notice={notice} />
        {!preview && editing !== "page" && (
          <EditedScope
            layout={current}
            component={component}
            pageName={page.name}
            onBack={() => openScope("page")}
          />
        )}
        {translating ? (
          <TranslationsPanel
            layout={current}
            onChange={(translations, typing) =>
              change({ ...current, translations }, page.id, selection, typing)
            }
          />
        ) : preview ? (
          <Preview
            page={page}
            template={page.useTemplate ? template : null}
            values={values}
            render={pageRender}
            theme={current.theme}
            device={device}
            onAdapt={() => updatePage({ scaling: "reflow" }, selection)}
          />
        ) : (
          <DesignerPanes
            tree={
              treeOpen && (
                <TreePanel
                  pages={pages}
                  page={surface}
                  components={components}
                  template={template}
                  editing={editing}
                  dialogs={dialogs}
                  catalog={catalog}
                  selectedIds={chosenIds}
                  activeLayer={layer.id}
                  hidden={hidden}
                  flagged={flaggedWidgets(issues, editing === "page" ? `page:${page.id}` : editing)}
                  onSelectPage={(id) => openScope("page", id)}
                  onAddPage={() => addPage(false)}
                  onOpenComponent={(id) => openScope(`component:${id}`)}
                  onAddComponent={addComponent}
                  onOpenTemplate={() => openScope("template")}
                  onCreateTemplate={createTemplate}
                  onSelectWidget={(id, toggle) => {
                    const rest = chosen.map((w) => w.id).filter((other) => other !== id);
                    pick(!toggle ? [id] : chosenIds.has(id) ? rest : [...rest, id]);
                  }}
                  onActiveLayer={setActiveLayer}
                  onToggleHidden={(id) => setHidden((prev) => toggled(prev, id))}
                  onChangeLayers={(patch, typing) => updatePage(patch, selection, typing)}
                />
              )
            }
            canvas={
              <CanvasEditor
                key={editing === "page" ? page.id : editing}
                view={view}
                onScale={setScale}
                issues={issues.length}
                page={surface}
                selected={selected}
                chosen={chosenIds}
                hidden={hidden}
                render={scopeRender}
                pick={pick}
                remove={removeWidget}
                duplicate={duplicate}
                {...canvasEdits}
                arrange={arrange}
                components={placeable}
                makeComponent={editable.length ? makeFromSelection : undefined}
                editComponent={
                  definition && !multi ? () => openScope(`component:${definition.id}`) : undefined
                }
                underlay={underlay || undefined}
                theme={current.theme}
              />
            }
            inspector={
              inspectorOpen && (
                <DesignerInspector
                  scope={{
                    multi,
                    chosen,
                    editable,
                    selected,
                    Icon,
                    component,
                    editedTemplate,
                    surface,
                    widgets,
                    pick,
                    updateWidget,
                    binding,
                    definition,
                    openScope,
                    catalog,
                    params,
                    published,
                    source,
                    live,
                    alarmRules,
                    prefix,
                    setPrefix,
                    updatePage,
                    uploadImage,
                    uploadError,
                    pages,
                    page,
                    index,
                    duplicate,
                    removeWidget,
                    editing,
                    reflowPage,
                    setLayerOf,
                    current,
                    template,
                    change,
                    ...componentEdits,
                    pageIndex,
                    movePage,
                    pageLimit,
                    addPage,
                    removePage,
                    resizeScreen,
                    arrange,
                    makeFromSelection,
                    components,
                    pageButton,
                  }}
                />
              )
            }
          />
        )}
      </fieldset>
    </ScreenText.Provider>
  );
}

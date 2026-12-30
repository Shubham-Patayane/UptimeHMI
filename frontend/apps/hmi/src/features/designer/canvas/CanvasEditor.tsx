import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { MousePointer2 } from "lucide-react";
import {
  defaultSize,
  limits,
  type Component,
  type Kind,
  type Page,
  type PipePoint,
  type ScreenTheme,
  type Widget,
} from "@uptimehmi/model/screens.ts";
import type { PluginManifest } from "@uptimehmi/screens/plugins/customWidgets.ts";
import { AddWidgetModal } from "../AddWidgetModal.tsx";
import { stacked, useSize } from "@uptimehmi/screens/stage/Canvas.tsx";
import { within } from "@uptimehmi/screens/layout/boxes.ts";
import type { Box } from "@uptimehmi/screens/layout/boxes.ts";
import { type Arrange } from "@uptimehmi/screens/layout/arrange.ts";
import { fitScale } from "../studio.ts";
import { darkTheme, themeVars } from "@uptimehmi/screens/layout/variants.ts";
import { CanvasGuides } from "./CanvasGuides.tsx";
import { CanvasWidgets } from "./CanvasWidgets.tsx";
import { ContextMenu } from "../../../components/ContextMenu.tsx";
import { canvasMenu } from "./canvasMenuItems.ts";
import { useCanvasMenu } from "./useCanvasMenu.ts";
import { nudged } from "./nudge.ts";
import { CanvasStatus } from "./CanvasStatus.tsx";
import { CanvasTools } from "./CanvasTools.tsx";
import { PipeHandles } from "./PipeHandles.tsx";
import { PipeOverlay } from "./PipeOverlay.tsx";
import { usePipeBend } from "./usePipeBend.ts";
import { canvasKeyDown } from "./canvasKeys.ts";
import { noGuides } from "./canvasGesture.ts";
import { area } from "./marquee.ts";
import { useCanvasGestures } from "./useCanvasGestures.ts";
import { usePipeDrawing } from "./usePipeDrawing.ts";
import { useEdgeScroll } from "./useEdgeScroll.ts";
import { useRoomView } from "./useRoomView.ts";
import type { View } from "./useView.ts";
import { canvasLocal, canvasPoint } from "./canvasPointer.ts";

const dragType = "application/x-uptimehmi-kind";

type Props = {
  page: Page;
  selected?: Widget;
  chosen: ReadonlySet<string>;
  hidden: ReadonlySet<string>;
  render: (widget: Widget) => ReactNode;
  pick: (ids: string[], primary?: string) => void;
  add: (kind: Kind, at?: { x: number; y: number }) => void;
  addPlugin?: (plugin: PluginManifest, at?: { x: number; y: number }) => void;
  addPipe: (points: PipePoint[]) => void;
  bendPipe: (id: string, points: PipePoint[]) => void;
  move: (boxes: ReadonlyMap<string, Box>) => void;
  remove: () => void;
  duplicate: () => void;
  copy: () => void;
  paste?: () => void;
  arrange: (op: Arrange) => void;
  // Components that may be placed here; ones that would contain this surface are left out.
  components: readonly Component[];
  addInstance: (component: string, at?: { x: number; y: number }) => void;
  makeComponent?: () => void;
  editComponent?: () => void;
  // Template chrome drawn dimmed beneath the page; it never takes pointer input in the editor.
  underlay?: ReactNode;
  // The scale actually drawn is reported back.
  view: View;
  onScale: (scale: number) => void;
  /** How many problems would stop a save, in the whole layout. */
  issues: number;
  theme?: ScreenTheme;
};

// Room kept free around a page that is fitted to the workspace, on both sides together.
const around = 112;

export function CanvasEditor({
  page,
  selected,
  chosen,
  hidden,
  render,
  pick,
  add,
  addPlugin,
  addPipe,
  bendPipe,
  move,
  remove,
  duplicate,
  copy,
  paste,
  arrange,
  components,
  addInstance,
  makeComponent,
  editComponent,
  underlay,
  view,
  onScale,
  issues,
  theme,
}: Props) {
  const [picker, setPicker] = useState<{ at?: { x: number; y: number } } | null>(null);
  const workspace = useRef<HTMLDivElement>(null);
  const surface = useRef<HTMLDivElement>(null);
  const pointer = useRef<HTMLSpanElement>(null);
  const room = useSize(workspace);
  const scale =
    view.zoom ||
    fitScale(page, {
      width: Math.max(0, room.width - around),
      height: Math.max(0, room.height - around),
    });
  const full = page.widgets.length >= limits.widgets;
  const locked = new Set(page.layers.filter((l) => l.locked).map((l) => l.id));
  const editable = stacked(page, (l) => !hidden.has(l.id) && !l.locked);
  const active = editable.filter((w) => chosen.has(w.id));
  const pipe = usePipeDrawing(addPipe);
  const { drawing } = pipe;
  const pointers = useCanvasGestures({
    page,
    chosen,
    hidden,
    locked,
    editable,
    active,
    local,
    pick,
    move,
  });
  const { gesture, marquee } = pointers;
  const context = useCanvasMenu({
    busy: !!drawing || !!gesture || !!marquee,
    chosen,
    local,
    pick,
    onClose: focusCanvas,
  });
  const { menu, open: openMenu } = context;
  const boxNow = (widget: Widget): Box => gesture?.boxes.get(widget.id) ?? widget;
  const picked = page.widgets.filter((w) => chosen.has(w.id)).map(boxNow);
  const shown = stacked(page, (layer) => !hidden.has(layer.id));

  const bend = usePipeBend({
    pipe: drawing || gesture || chosen.size > 1 ? undefined : editable.find((w) => w === selected),
    page,
    local,
    onBend: bendPipe,
    onDone: focusCanvas,
  });

  useRoomView({ workspace, surface, page, room, scale, view, selected });
  useEdgeScroll(workspace, !!gesture || !!marquee, (pointer) => {
    if (gesture) pointers.follow(pointer);
    else if (marquee) pointers.stretch(pointer);
  });

  useEffect(() => {
    onScale(scale);
  }, [scale, onScale]);

  // Written straight to the DOM so tracking the pointer never re-renders the widgets.
  function showPointer(e?: { clientX: number; clientY: number }) {
    if (!pointer.current) return;
    if (!e) {
      pointer.current.textContent = "–";
      return;
    }
    const [x, y] = local(e);
    pointer.current.textContent = `${Math.round(x)}, ${Math.round(y)}`;
  }

  function local(e: { clientX: number; clientY: number }): PipePoint {
    return canvasLocal(e, surface.current!.getBoundingClientRect(), page, scale);
  }

  function toCanvasPoint(
    e: { clientX: number; clientY: number; altKey: boolean },
    prev?: PipePoint,
  ): PipePoint {
    return canvasPoint(e, surface.current!.getBoundingClientRect(), page, scale, prev);
  }

  // Without scrolling: the page must stay where the user left it.
  function focusCanvas() {
    surface.current?.focus({ preventScroll: true });
  }

  function pickWidget(kind: Kind, at?: { x: number; y: number }) {
    if (kind === "pipe") pipe.start();
    else add(kind, at);
    focusCanvas();
  }

  const menuItems = canvasMenu({
    widget: !!menu?.widget,
    full,
    empty: !editable.length,
    onAdd: () => setPicker({ at: menu?.at }),
    onDraw: pipe.start,
    onSelectAll: () => pick(editable.map((w) => w.id)),
    duplicate,
    copy,
    paste,
    remove,
    makeComponent,
    editComponent,
  });

  return (
    <div className="sb-board">
      <CanvasTools
        drawing={drawing}
        full={full}
        count={active.length}
        bending={!!bend.pipe}
        arrange={arrange}
        onAdd={() => setPicker({})}
        onDraw={pipe.start}
        onFinish={() => pipe.finish()}
        onCancel={pipe.cancel}
      />
      <div className="sb-workspace" ref={workspace}>
        {/* The page and the room around it, where widgets can be parked while arranging. */}
        <div
          className="sb-room"
          data-drawing={!!drawing}
          style={{
            width: (page.width + 2 * limits.outside) * scale,
            height: (page.height + 2 * limits.outside) * scale,
          }}
          onMouseDown={(e) => {
            // A press beside the page would take the keyboard away from the canvas.
            if (e.button !== 0 || surface.current!.contains(e.target as Node)) return;
            e.preventDefault();
            focusCanvas();
          }}
          onPointerLeave={() => showPointer()}
          onPointerDown={(e) => {
            if (drawing) {
              if (e.button !== 0) return;
              e.stopPropagation();
              pipe.addPoint(toCanvasPoint(e, drawing.at(-1)));
              focusCanvas();
              return;
            }
            if (e.button !== 0 || (e.target as Element).closest(".sb-item")) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            pointers.beginMarquee(e);
          }}
          onPointerMove={(e) => {
            showPointer(e);
            if (drawing) pipe.setCursor(toCanvasPoint(e, drawing.at(-1)));
            else pointers.stretch(e);
          }}
          onPointerUp={pointers.finishMarquee}
          onPointerCancel={pointers.cancelMarquee}
          onContextMenu={(e) => openMenu(e)}
          onDoubleClick={(e) => {
            if (drawing) {
              e.stopPropagation();
              pipe.finish();
            }
          }}
          onDragOver={(e) => {
            if (!e.dataTransfer.types.includes(dragType)) return;
            e.preventDefault();
            e.dataTransfer.dropEffect = "copy";
          }}
          onDrop={(e) => {
            const kind = e.dataTransfer.getData(dragType) as Kind;
            if (!kind || !(kind in defaultSize)) return;
            e.preventDefault();
            const [x, y] = local(e);
            add(kind, { x, y });
            focusCanvas();
          }}
        >
          <div
            className="sb-stage-frame"
            data-scheme={darkTheme(theme) ? "dark" : undefined}
            style={{ width: page.width * scale, height: page.height * scale, ...themeVars(theme) }}
          >
            <div
              ref={surface}
              className="sb-surface sb-editing"
              tabIndex={0}
              aria-label={`${page.name} screen`}
              data-drawing={!!drawing}
              style={
                {
                  width: page.width,
                  height: page.height,
                  transform: `scale(${scale})`,
                  "--zoom": scale,
                } as CSSProperties
              }
              onKeyDown={(event) =>
                canvasKeyDown(event, {
                  drawing: !!drawing,
                  active: active.length,
                  full,
                  editableIds: editable.map((widget) => widget.id),
                  finishPipe: () => pipe.finish(),
                  cancelDraw: pipe.cancel,
                  duplicate,
                  pick,
                  copy,
                  paste,
                  remove,
                  nudge: (key, fine) => nudged({ key, fine, active, page, move }),
                })
              }
            >
              {underlay}
              <CanvasWidgets
                page={page}
                shown={shown}
                selected={selected}
                chosen={chosen}
                locked={locked}
                bent={bend.pipe}
                boxNow={boxNow}
                pointers={pointers}
                render={render}
                onMenu={openMenu}
                onFocus={focusCanvas}
                editComponent={editComponent}
              />
              {shown.some((widget) => !within(page, boxNow(widget))) && (
                <div className="sb-page-edge" />
              )}
              <CanvasGuides
                size={page}
                guides={gesture?.guides ?? noGuides}
                band={marquee && area(marquee)}
              />
              {bend.pipe && (
                <PipeHandles
                  size={page}
                  scale={scale}
                  bend={bend}
                  onMenu={(e) => openMenu(e, selected)}
                />
              )}
              {drawing && <PipeOverlay size={page} points={drawing} cursor={pipe.cursor} />}
              {!page.widgets.length && !drawing && (
                <div className="sb-hint">
                  <MousePointer2 size={22} />
                  Drag a widget onto the screen.
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
      <CanvasStatus page={page} picked={picked} scale={scale} pointer={pointer} issues={issues} />
      {menu && <ContextMenu x={menu.x} y={menu.y} items={menuItems} onClose={context.close} />}
      {picker && (
        <AddWidgetModal
          components={components}
          onPick={(kind) => pickWidget(kind, picker.at)}
          onPickPlugin={(plugin) => {
            addPlugin?.(plugin, picker.at);
            focusCanvas();
          }}
          onPickComponent={(id) => {
            addInstance(id, picker.at);
            focusCanvas();
          }}
          onClose={() => {
            setPicker(null);
            focusCanvas();
          }}
        />
      )}
    </div>
  );
}

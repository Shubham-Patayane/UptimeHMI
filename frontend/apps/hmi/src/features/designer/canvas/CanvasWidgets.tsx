import type { MouseEvent, ReactNode } from "react";
import type { Page, Widget } from "@uptimehmi/model/screens.ts";
import { onPage, type Box } from "@uptimehmi/screens/layout/boxes.ts";
import { CanvasItem } from "./CanvasItem.tsx";
import type { useCanvasGestures } from "./useCanvasGestures.ts";

type Props = {
  page: Page;
  shown: readonly Widget[];
  selected?: Widget;
  chosen: ReadonlySet<string>;
  locked: ReadonlySet<string>;
  /** The chosen pipe while one of its points is dragged. */
  bent?: Widget;
  boxNow: (widget: Widget) => Box;
  pointers: ReturnType<typeof useCanvasGestures>;
  render: (widget: Widget) => ReactNode;
  onMenu: (e: MouseEvent, widget?: Widget) => void;
  onFocus: () => void;
  editComponent?: () => void;
};

/** The widgets on the canvas, each in the frame that selects, moves and resizes it. */
export function CanvasWidgets({
  page,
  shown,
  selected,
  chosen,
  locked,
  bent,
  boxNow,
  pointers,
  render,
  onMenu,
  onFocus,
  editComponent,
}: Props) {
  const { gesture } = pointers;
  return shown.map((saved) => {
    const primary = saved === selected;
    const widget = bent?.id === saved.id ? bent : saved;
    const isLocked = locked.has(widget.layer);
    const box = boxNow(widget);
    return (
      <CanvasItem
        key={widget.id}
        widget={widget}
        box={box}
        selected={primary || chosen.has(widget.id)}
        primary={primary && chosen.size > 1}
        locked={isLocked}
        parked={!onPage(page, box)}
        mode={gesture?.id === widget.id ? gesture.mode : undefined}
        resizable={primary && chosen.size <= 1 && !isLocked}
        onBegin={(e, mode) => pointers.begin(e, widget, mode)}
        onFollow={pointers.follow}
        onEnd={pointers.end}
        onCancel={pointers.cancel}
        onMenu={(e) => onMenu(e, isLocked ? undefined : widget)}
        onFocus={onFocus}
        onOpen={() => {
          if (widget.kind === "component") editComponent?.();
        }}
      >
        {render(widget)}
      </CanvasItem>
    );
  });
}

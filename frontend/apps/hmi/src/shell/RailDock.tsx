import type { ReactNode } from "react";
import { Splitter } from "../components/Splitter.tsx";
import { railPane, railStep } from "./railWidth.ts";
import { usePeek } from "./usePeek.ts";
import type { RailState } from "./useRail.ts";

type Props = {
  rail: RailState;
  /** The menu itself; `onPin` pins it or lets it hide. */
  children: (onPin: () => void) => ReactNode;
};

/** Holds the side menu: beside the page when pinned, else out of sight until the mouse reaches the left edge. */
export function RailDock({ rail, children }: Props) {
  const { open, setOpen, box, onPointerEnter, onPointerLeave } = usePeek();
  const { pinned, width } = rail;
  if (!pinned && !open)
    return (
      <div className="rail-edge" aria-hidden="true" onPointerEnter={() => setOpen(true)}>
        <span />
      </div>
    );
  const hover = pinned ? {} : { onPointerEnter, onPointerLeave };
  return (
    <div ref={box} className="rail-dock" data-peek={!pinned} style={{ width }} {...hover}>
      {children(() => {
        // Letting go of it must not make it vanish from under the mouse.
        setOpen(pinned);
        rail.toggle();
      })}
      <Splitter
        label="Side menu width"
        pane={railPane}
        width={width}
        side="left"
        step={railStep(width)}
        onChange={rail.resize}
      />
    </div>
  );
}

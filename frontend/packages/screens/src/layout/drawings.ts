import type { Widget } from "@uptimehmi/model/screens.ts";
import { overlaps, within, type Box } from "./boxes.ts";

/** Widgets that only make sense together, such as a pump and a tank with the pipe between them. */
export type Drawing = { box: Box; widgets: Widget[] };

function around(widgets: readonly Widget[]): Box {
  const x = Math.min(...widgets.map((w) => w.x));
  const y = Math.min(...widgets.map((w) => w.y));
  return {
    x,
    y,
    w: Math.max(...widgets.map((w) => w.x + w.w)) - x,
    h: Math.max(...widgets.map((w) => w.y + w.h)) - y,
  };
}

const isPipe = (widget: Widget) => widget.kind === "pipe";

/** Everything reached from one pipe by way of pipes: the widgets a pipe touches, and the pipes those touch. */
function reach(start: Widget, widgets: readonly Widget[]): Set<Widget> {
  const found = new Set([start]);
  for (const from of found)
    for (const to of widgets) if ((isPipe(from) || isPipe(to)) && overlaps(from, to)) found.add(to);
  return found;
}

const centredIn = (box: Box, { x, y, w, h }: Box) =>
  within(
    { width: box.w, height: box.h },
    { x: x + w / 2 - box.x, y: y + h / 2 - box.y, w: 0, h: 0 },
  );

/** Splits off the drawings: widgets joined by pipes, with whatever lies among them. A pipe that joins nothing is
 * dropped. Each drawing keeps the paint order of its widgets. */
export function splitDrawings(widgets: readonly Widget[]): { drawings: Drawing[]; rest: Widget[] } {
  const drawings: Drawing[] = [];
  let rest = [...widgets];
  for (let pipe = rest.find(isPipe); pipe; pipe = rest.find(isPipe)) {
    const joined = reach(pipe, rest);
    if ([...joined].filter((w) => !isPipe(w)).length < 2) {
      rest = rest.filter((w) => w !== pipe);
      continue;
    }
    const area = around([...joined]);
    const members = rest.filter((w) => joined.has(w) || centredIn(area, w));
    drawings.push({ box: around(members), widgets: members });
    rest = rest.filter((w) => !members.includes(w));
  }
  return { drawings, rest };
}

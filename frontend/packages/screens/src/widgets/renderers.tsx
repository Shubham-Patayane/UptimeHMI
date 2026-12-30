import type { ReactNode } from "react";
import type { Kind, Widget } from "@uptimehmi/model/screens.ts";
import type { Tag, Value } from "@uptimehmi/model/tags.ts";
import { Schematic } from "./drawn/Schematic.tsx";
import { schematicKinds } from "./drawn/schematicArt.tsx";
import { Sightglass } from "./drawn/Sightglass.tsx";

export type DrawnProps = {
  widget: Widget;
  tag?: Tag;
  value?: Value;
};

export type DrawnRenderer = (props: DrawnProps) => ReactNode;

/** Drawn built-ins that are not packed faces. Add a kind here and a module under drawn/. */
export const drawnRenderers: Partial<Record<Kind, DrawnRenderer>> = {
  sightglass: ({ tag, value }) => <Sightglass tag={tag} value={value} />,
  ...Object.fromEntries(
    schematicKinds.map((kind): [Kind, DrawnRenderer] => [
      kind,
      ({ tag, value }) => <Schematic kind={kind} tag={tag} value={value} />,
    ]),
  ),
};

export function drawnRenderer(kind: string): DrawnRenderer | undefined {
  return drawnRenderers[kind as Kind];
}

import type { ComponentType } from "react";
import type { Kind } from "@uptimehmi/model/screens.ts";
import { SchematicArt, schematicKinds } from "./schematicArt.tsx";
import "../../css/schematic.css";

type Icon = ComponentType<{ size?: number }>;

/** In lists, schematic equipment is its own icon. */
export const schematicIcons: Partial<Record<Kind, Icon>> = Object.fromEntries(
  schematicKinds.map((kind): [Kind, Icon] => [
    kind,
    ({ size = 20 }) => (
      <span className="sb-line-icon" style={{ width: size, height: size }}>
        <SchematicArt kind={kind} level={0.6} />
      </span>
    ),
  ]),
);

import type { Widget } from "@uptimehmi/model/screens.ts";
import type { Tag, Value } from "@uptimehmi/model/tags.ts";

export type Write = (id: string, value: Value) => Promise<void>;
export type InputWidget =
  | Extract<Widget, { kind: "dropdown" | "segmented" | "stepper" | "recipe" }>
  | (Widget & { kind: "textinput" });
/** What each control gets: the tag, its reading as a number, and how to write it. */
export type Bound = {
  label: string;
  tag: Tag;
  value: number | undefined;
  enabled: boolean;
  send: (next: number) => Promise<void>;
};

const inputKinds: readonly string[] = ["dropdown", "segmented", "stepper", "textinput", "recipe"];
export const isInputWidget = (widget: Widget): widget is InputWidget =>
  inputKinds.includes(widget.kind);

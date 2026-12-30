import { useState } from "react";
import type { Source } from "@uptimehmi/model/opc.ts";
import { acceptsTag } from "@uptimehmi/model/screens.ts";
import type { Tag, Value } from "@uptimehmi/model/tags.ts";
import { ChoiceInput } from "./ChoiceInput.tsx";
import { InputFrame } from "./InputFrame.tsx";
import { PresetPicker } from "./PresetPicker.tsx";
import { StepperInput } from "./StepperInput.tsx";
import { TextInput } from "./TextInput.tsx";
import type { Write, InputWidget, Bound } from "./inputKinds.ts";
import "../../css/inputWidgets.css";

// On/off tags offer the values 0 and 1, so a boolean reading is compared and written as a number.
const numeric = (value: Value | undefined) =>
  typeof value === "boolean"
    ? Number(value)
    : typeof value === "number" && Number.isFinite(value)
      ? value
      : undefined;

/** A control that writes one value: a list, buttons, a stepper, a number or a preset. */
export function InputWidgetView({
  widget,
  tag,
  source,
  value,
  write,
  presets,
  apply,
}: {
  widget: InputWidget;
  tag?: Tag;
  source: Source;
  value: Value | undefined;
  write?: Write;
  presets: readonly string[];
  apply?: (index: number) => Promise<void>;
}) {
  const [pending, setPending] = useState(false);
  if (widget.kind === "recipe")
    return (
      <InputFrame widget={widget} source={source} locked={!apply}>
        <PresetPicker widget={widget} presets={presets} apply={apply} />
      </InputFrame>
    );
  if (!tag || !acceptsTag(widget.kind, tag))
    return (
      <InputFrame widget={widget} source={source} locked={false}>
        <span className="sb-cw-note danger" title="Choose another tag">
          Binding unavailable
        </span>
      </InputFrame>
    );
  const reading = numeric(value);
  const enabled = !!write && reading !== undefined && !pending;
  async function send(next: number) {
    if (!write || !tag || pending) return;
    setPending(true);
    try {
      await write(tag.id, tag.type === "boolean" ? next !== 0 : next);
    } finally {
      setPending(false);
    }
  }
  const sending = (next: number) => send(next).catch(() => {});
  const body: Bound = {
    label: widget.label || "Untitled",
    tag,
    value: reading,
    enabled,
    send: sending,
  };
  return (
    <InputFrame widget={widget} tag={tag} source={source} locked={!write}>
      {widget.kind === "stepper" ? (
        <StepperInput {...body} step={widget.step} />
      ) : widget.kind === "textinput" ? (
        <TextInput {...body} send={send} />
      ) : (
        <ChoiceInput {...body} options={widget.options} kind={widget.kind} />
      )}
    </InputFrame>
  );
}

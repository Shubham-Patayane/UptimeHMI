import type { Tag } from "@uptimehmi/model/tags.ts";
import { Numpad } from "./Numpad.tsx";

type Props = {
  open: boolean;
  setOpen: (open: boolean) => void;
  label: string;
  tag: Tag;
  value: number | undefined;
  send: (next: number) => unknown;
};

/** The touch keypad for one tag, with its unit and limits. It closes as soon as a value is applied. */
export function TagKeypad({ open, setOpen, label, tag, value, send }: Props) {
  return (
    <Numpad
      open={open}
      label={label}
      unit={tag.unit}
      currentValue={value}
      min={tag.min}
      max={tag.max}
      onClose={() => setOpen(false)}
      onApply={(next) => {
        setOpen(false);
        void send(next);
      }}
    />
  );
}

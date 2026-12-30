import type { ReactNode } from "react";
import type { Tone } from "./tones.ts";
import "./tones.css";
import "./statusLabel.css";

/** A state with its coloured dot. `children` say more about it, such as since when. */
export function StatusLabel({
  tone,
  label,
  children,
}: {
  tone: Tone;
  label: string;
  children?: ReactNode;
}) {
  return (
    <span className="status-label" data-tone={tone}>
      <b>{label}</b> {children}
    </span>
  );
}

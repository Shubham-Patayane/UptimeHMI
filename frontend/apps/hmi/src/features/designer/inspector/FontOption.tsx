import type { CSSProperties } from "react";
import { fontNames, fontStacks } from "@uptimehmi/screens/layout/variants.ts";

/** A font choice written in its own face. */
export function FontOption({ font, text }: { font: keyof typeof fontStacks; text?: string }) {
  return (
    <option value={font} data-face style={{ "--face": fontStacks[font] } as CSSProperties}>
      {text ?? fontNames[font]}
    </option>
  );
}

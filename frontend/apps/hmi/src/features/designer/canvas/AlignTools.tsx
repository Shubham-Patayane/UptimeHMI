import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignHorizontalDistributeCenter,
  AlignStartHorizontal,
  AlignStartVertical,
  AlignVerticalDistributeCenter,
  MoveHorizontal,
  MoveVertical,
} from "lucide-react";
import type { Arrange } from "@uptimehmi/screens/layout/arrange.ts";

const arrangeTools = [
  ["left", AlignStartVertical, "Align left", 2],
  ["center", AlignCenterVertical, "Align centers", 2],
  ["right", AlignEndVertical, "Align right", 2],
  ["top", AlignStartHorizontal, "Align top", 2],
  ["middle", AlignCenterHorizontal, "Align middles", 2],
  ["bottom", AlignEndHorizontal, "Align bottom", 2],
  ["x", AlignHorizontalDistributeCenter, "Distribute horizontally", 3],
  ["y", AlignVerticalDistributeCenter, "Distribute vertically", 3],
  ["w", MoveHorizontal, "Match width of primary", 2],
  ["h", MoveVertical, "Match height of primary", 2],
] as const;

/** Buttons that line up, space out or resize the selected widgets together. */
export function AlignTools({ count, arrange }: { count: number; arrange: (op: Arrange) => void }) {
  return (
    <div className="sb-row sb-align" role="group" aria-label="Align and distribute">
      {arrangeTools.map(([op, Icon, label, min]) => (
        <button
          key={op}
          aria-label={label}
          title={label}
          disabled={count < min}
          onClick={() => arrange(op)}
        >
          <Icon size={14} />
        </button>
      ))}
    </div>
  );
}

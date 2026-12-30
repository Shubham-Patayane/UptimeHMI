import { ArrowDown, ArrowUp, Trash2 } from "lucide-react";

export type Arrange = "add" | "remove" | "up" | "down";

type Props = {
  index: number;
  count: number;
  editable: boolean;
  arrange: (action: Arrange) => void;
};

/** Moves or deletes the selected step. */
export function StepActions({ index, count, editable, arrange }: Props) {
  return (
    <div className="row">
      <button
        className="btn"
        aria-label="Move up"
        title="Move up"
        disabled={!editable || index === 0}
        onClick={() => arrange("up")}
      >
        <ArrowUp />
      </button>
      <button
        className="btn"
        aria-label="Move down"
        title="Move down"
        disabled={!editable || index === count - 1}
        onClick={() => arrange("down")}
      >
        <ArrowDown />
      </button>
      <button
        className="btn"
        aria-label="Delete step"
        title="Delete step"
        disabled={!editable || count === 1}
        onClick={() => arrange("remove")}
      >
        <Trash2 />
      </button>
    </div>
  );
}

import { useEffect, useRef } from "react";
import type { Program } from "@uptimehmi/model/program.ts";
import { Play } from "lucide-react";
import { kinds, lookup, stepNumber, summary } from "./sequenceModel.ts";

type Props = {
  steps: Program["steps"];
  index: number;
  running: boolean;
  tagById: ReturnType<typeof lookup>;
  onSelect: (index: number) => void;
};

/** Every step in order. The current one stays in view. */
export function StepList({ steps, index, running, tagById, onSelect }: Props) {
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const box = list.current;
    const row = box?.children[index] as HTMLElement | undefined;
    if (!box || !row) return;
    if (row.offsetTop < box.scrollTop) box.scrollTop = row.offsetTop;
    else if (row.offsetTop + row.offsetHeight > box.scrollTop + box.clientHeight) {
      box.scrollTop = row.offsetTop + row.offsetHeight - box.clientHeight;
    }
  }, [index]);
  return (
    <div className="seq-list" ref={list}>
      {steps.map((s, i) => {
        const { label, icon: Icon } = kinds[s.kind];
        const active = running && index === i;
        return (
          <button
            key={i}
            aria-pressed={index === i}
            disabled={running}
            className="seq-row"
            onClick={() => onSelect(i)}
          >
            <span className="seq-number">
              {active ? <Play size={14} fill="currentColor" /> : stepNumber(i + 1)}
            </span>
            <span className="seq-type">
              <Icon size={16} /> {label}
            </span>
            <span>{summary(s, tagById)}</span>
          </button>
        );
      })}
    </div>
  );
}

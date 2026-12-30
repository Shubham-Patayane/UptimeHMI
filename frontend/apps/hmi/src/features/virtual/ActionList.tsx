import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import type { Tag } from "@uptimehmi/model/tags.ts";
import { virtualLimits, type Action } from "@uptimehmi/model/virtual.ts";
import { actionKinds, newAction } from "./scriptModel.ts";

export function ActionList({
  actions,
  depth,
  writable,
  room,
  update,
}: {
  actions: Action[];
  depth: number;
  writable: Tag[];
  room: boolean;
  update: (actions: Action[]) => void;
}) {
  const set = (index: number, action: Action) => update(actions.with(index, action));
  const move = (index: number, by: number) => {
    const next = [...actions];
    next.splice(index + by, 0, ...next.splice(index, 1));
    update(next);
  };
  return (
    <div className="logic-actions">
      {actions.map((action, i) => (
        <div className="logic-action" key={i}>
          <div className="logic-action-head">
            <b>{actionKinds[action.kind]}</b>
            {action.kind === "write" && (
              <>
                <select
                  aria-label="Tag to write"
                  value={action.tag}
                  onChange={(e) => set(i, { ...action, tag: e.target.value })}
                >
                  {!writable.some((t) => t.id === action.tag) && (
                    <option value={action.tag} disabled>
                      {action.tag} · not writable
                    </option>
                  )}
                  {writable.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.label}
                      {"node" in t ? " · PLC" : ""}
                    </option>
                  ))}
                </select>
                <span>:=</span>
                <input
                  className="mono"
                  aria-label="Value expression"
                  value={action.expression}
                  maxLength={virtualLimits.expression}
                  onChange={(e) => set(i, { ...action, expression: e.target.value })}
                />
              </>
            )}
            {action.kind === "delay" && (
              <>
                <input
                  type="number"
                  aria-label="Delay in milliseconds"
                  min={1}
                  max={virtualLimits.delay}
                  step={1}
                  value={Number.isFinite(action.ms) ? action.ms : ""}
                  onChange={(e) => set(i, { ...action, ms: e.target.valueAsNumber })}
                />
                <span>ms</span>
              </>
            )}
            {action.kind === "log" && (
              <input
                aria-label="Log message"
                value={action.message}
                maxLength={virtualLimits.message}
                onChange={(e) => set(i, { ...action, message: e.target.value })}
              />
            )}
            {action.kind === "if" && (
              <input
                className="mono"
                aria-label="If expression"
                value={action.expression}
                maxLength={virtualLimits.expression}
                onChange={(e) => set(i, { ...action, expression: e.target.value })}
              />
            )}
            <span className="logic-action-tools">
              <button
                type="button"
                className="btn"
                aria-label="Move up"
                disabled={i === 0}
                onClick={() => move(i, -1)}
              >
                <ArrowUp size={14} />
              </button>
              <button
                type="button"
                className="btn"
                aria-label="Move down"
                disabled={i === actions.length - 1}
                onClick={() => move(i, 1)}
              >
                <ArrowDown size={14} />
              </button>
              <button
                type="button"
                className="btn danger"
                aria-label="Remove action"
                onClick={() => update(actions.filter((_, n) => n !== i))}
              >
                <Trash2 size={14} />
              </button>
            </span>
          </div>
          {action.kind === "if" &&
            (["do", "else"] as const).map((branch) => (
              <div className="logic-branch" key={branch}>
                <small>{branch === "do" ? "Then" : "Else"}</small>
                <ActionList
                  actions={action[branch]}
                  depth={depth + 1}
                  writable={writable}
                  room={room}
                  update={(list) => set(i, { ...action, [branch]: list })}
                />
              </div>
            ))}
        </div>
      ))}
      <div className="row logic-add">
        {(Object.keys(actionKinds) as Action["kind"][]).map((kind) => (
          <button
            type="button"
            className="btn"
            key={kind}
            disabled={!room || (kind === "if" && depth >= virtualLimits.depth)}
            onClick={() => update([...actions, newAction(kind, writable)])}
          >
            <Plus size={14} />
            {actionKinds[kind]}
          </button>
        ))}
      </div>
    </div>
  );
}

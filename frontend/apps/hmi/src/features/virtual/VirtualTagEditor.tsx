import { useState } from "react";
import { Save } from "lucide-react";
import type { Tag, Values } from "@uptimehmi/model/tags.ts";
import {
  evaluateVirtual,
  parseVirtualTags,
  virtualLimits,
  type VirtualTag,
} from "@uptimehmi/model/virtual.ts";
import { FormButtons } from "../../components/FormButtons.tsx";
import { format } from "./scriptModel.ts";

/** The form for a new or existing virtual tag, with its result from live values. */
export function VirtualTagEditor({
  tag,
  fresh,
  list,
  signals,
  values,
  cancel,
  publish,
}: {
  tag: VirtualTag;
  fresh: boolean;
  list: VirtualTag[];
  signals: Tag[];
  values: Values;
  cancel: () => void;
  publish: (list: VirtualTag[]) => Promise<void>;
}) {
  const [draft, setDraft] = useState(tag);
  const [busy, setBusy] = useState(false);
  const next = fresh ? [...list, draft] : list.map((t) => (t.id === tag.id ? draft : t));
  let error = "";
  let preview: Values[string] | undefined;
  try {
    const parsed = parseVirtualTags(next, signals);
    const inputs = Object.fromEntries(
      Object.entries(values).filter(([id]) => !list.some((t) => t.id === id)),
    );
    preview = evaluateVirtual(parsed, inputs)[draft.id];
  } catch (e) {
    error = (e as Error).message;
  }
  const edit = (patch: Partial<VirtualTag>) => setDraft((d) => ({ ...d, ...patch }));
  const number = (value: string) => (value === "" ? NaN : Number(value));
  return (
    <form
      className="file card-form logic-form"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        try {
          await publish(parseVirtualTags(next, signals));
          cancel();
        } catch {
          /* The shell shows why the station rejected it. */
        } finally {
          setBusy(false);
        }
      }}
    >
      <h3>{fresh ? "New virtual tag" : `Edit · ${tag.label}`}</h3>
      <div className="logic-fields">
        <label>
          ID
          <input
            className="mono"
            value={draft.id}
            disabled={!fresh}
            maxLength={44}
            required
            onChange={(e) => edit({ id: e.target.value })}
          />
        </label>
        <label>
          Label
          <input
            value={draft.label}
            maxLength={48}
            required
            onChange={(e) => edit({ label: e.target.value })}
          />
        </label>
        <label>
          Type
          <select
            value={draft.type}
            onChange={(e) => {
              const type = e.target.value as VirtualTag["type"];
              edit(
                type === "boolean"
                  ? { type, min: 0, max: 1, unit: "", decimals: undefined }
                  : { type, min: 0, max: 100 },
              );
            }}
          >
            <option value="number">Number</option>
            <option value="boolean">On/off</option>
          </select>
        </label>
        {draft.type === "number" && (
          <>
            <label>
              Unit
              <input
                value={draft.unit}
                maxLength={16}
                onChange={(e) => edit({ unit: e.target.value })}
              />
            </label>
            <label>
              Minimum
              <input
                type="number"
                step="any"
                value={Number.isFinite(draft.min) ? draft.min : ""}
                onChange={(e) => edit({ min: number(e.target.value) })}
              />
            </label>
            <label>
              Maximum
              <input
                type="number"
                step="any"
                value={Number.isFinite(draft.max) ? draft.max : ""}
                onChange={(e) => edit({ max: number(e.target.value) })}
              />
            </label>
            <label>
              Decimals
              <select
                value={draft.decimals ?? ""}
                onChange={(e) =>
                  edit({ decimals: e.target.value === "" ? undefined : Number(e.target.value) })
                }
              >
                <option value="">Full precision</option>
                {Array.from({ length: virtualLimits.decimals + 1 }, (_, i) => (
                  <option key={i} value={i}>
                    {i}
                  </option>
                ))}
              </select>
            </label>
          </>
        )}
      </div>
      <label>
        Expression
        <input
          className="mono"
          value={draft.expression}
          maxLength={virtualLimits.expression}
          required
          placeholder="e.g. level * 0.4 + {ua_1234-5678}"
          aria-invalid={!!error}
          onChange={(e) => edit({ expression: e.target.value })}
        />
      </label>
      <div className="logic-preview" role="status">
        {error ? (
          <span className="danger">{error}</span>
        ) : (
          <>
            Live preview · <strong className="mono">{format(preview, draft.unit)}</strong>
          </>
        )}
      </div>
      <small>
        Read any tag by its ID, or write {"{id}"} for IDs with dashes. Operators: + − * / ! && || ==
        != &lt; &lt;= &gt; &gt;= and condition ? a : b. A missing or invalid input makes the result
        unavailable, never 0.
      </small>
      <FormButtons submit="Publish" icon={Save} disabled={busy || !!error} onCancel={cancel} />
    </form>
  );
}

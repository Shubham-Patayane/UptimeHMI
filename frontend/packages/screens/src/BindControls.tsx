import { bindRoles, type Bind } from "@uptimehmi/model/binds.ts";
import type { PluginWidget, Widget } from "@uptimehmi/model/screens.ts";
import type { Tag } from "@uptimehmi/model/tags.ts";

type BoundWidget = Widget | PluginWidget;

export function BindControls({
  widget,
  keys,
  titleOf,
  catalog,
  onChange,
}: {
  widget: BoundWidget;
  keys: readonly string[];
  titleOf: (key: string) => string;
  catalog: readonly Tag[];
  onChange: (next: BoundWidget, typing?: boolean) => void;
}) {
  return (
    <>
      {keys.map((key) => {
        const current = widget.binds?.[key];
        const title = titleOf(key);
        const setBind = (bind: Bind | undefined, typing = false) => {
          const next = { ...widget.binds };
          if (bind) next[key] = bind;
          else delete next[key];
          if (!Object.keys(next).length) {
            const { binds: _drop, ...rest } = widget;
            onChange(rest as BoundWidget, typing);
          } else onChange({ ...widget, binds: next }, typing);
        };
        return (
          <fieldset key={key} className="sb-binds">
            <legend>{title} binding</legend>
            <label>
              Source
              <select
                value={current?.from ?? ""}
                onChange={(e) => {
                  const from = e.target.value;
                  if (!from) {
                    setBind(undefined);
                    return;
                  }
                  setBind(
                    from === "tag"
                      ? { from: "tag", tag: catalog[0]?.id ?? "level" }
                      : from === "expr"
                        ? { from: "expr", expr: widget.tag || "level" }
                        : { from: "role", role: "operator" },
                  );
                }}
              >
                <option value="">Fixed {title.toLowerCase()}</option>
                <option value="tag">Tag</option>
                <option value="expr">Expression</option>
                <option value="role">Role</option>
              </select>
            </label>
            {current?.from === "tag" && (
              <label>
                Tag
                <select
                  value={current.tag}
                  onChange={(e) => setBind({ from: "tag", tag: e.target.value })}
                >
                  {catalog.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {current?.from === "expr" && (
              <label>
                Expression
                <input
                  value={current.expr}
                  maxLength={200}
                  onChange={(e) => setBind({ from: "expr", expr: e.target.value }, true)}
                />
              </label>
            )}
            {current?.from === "role" && (
              <label>
                Role
                <select
                  value={current.role}
                  onChange={(e) => {
                    const role = bindRoles.find((item) => item === e.target.value);
                    if (role) setBind({ from: "role", role });
                  }}
                >
                  {bindRoles.map((role) => (
                    <option key={role} value={role}>
                      {role}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <small>
              A tag, expression or role can fill this field. The widget tag binding stays as it is.
            </small>
          </fieldset>
        );
      })}
    </>
  );
}

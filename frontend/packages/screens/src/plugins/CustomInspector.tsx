import type { CustomProp, Widget } from "@uptimehmi/model/screens.ts";
import type { Tag } from "@uptimehmi/model/tags.ts";
import { BindControls } from "../BindControls.tsx";
import { placeAt } from "../layout/boxes.ts";
import { FreeProps } from "./FreeProps.tsx";
import { PluginField } from "./PluginField.tsx";
import { PluginPicker } from "./PluginPicker.tsx";
import { PluginTag } from "./PluginTag.tsx";
import { SlotFields } from "./SlotFields.tsx";
import {
  isSdkManifest,
  pluginBindableKeys,
  pluginFields,
  pluginSize,
  withPluginDefaults,
} from "./customWidgets.ts";
import { type Custom, usePlugins } from "./plugins.ts";

/** The designer's fields for a widget from a pack or a plugin. */
export function CustomInspector({
  widget,
  catalog,
  bounds,
  onChange,
}: {
  widget: Custom;
  catalog: readonly Tag[];
  bounds: { width: number; height: number };
  onChange: (next: Custom, typing?: boolean) => void;
}) {
  const { plugins, error, refresh } = usePlugins();
  const manifest = plugins?.find((p) => p.id === widget.plugin);
  const sdk = isSdkManifest(manifest);
  const declared = new Set(manifest?.props.map((p) => p.key));
  const extra = Object.entries(widget.props).filter(([key]) => !declared.has(key));
  const setProp = (key: string, value: CustomProp, typing = false) =>
    onChange({ ...widget, props: { ...widget.props, [key]: value } }, typing);
  const bind = manifest?.bind ?? "optional";
  function choose(id: string) {
    const next = plugins?.find((p) => p.id === id);
    if (!next) return onChange({ ...widget, plugin: "" });
    const [w, h] = pluginSize(next);
    onChange({
      ...widget,
      ...placeAt(bounds, { x: widget.x, y: widget.y, w, h }, widget),
      label: next.title,
      plugin: next.id,
      kind: widget.kind === "custom" ? "custom" : next.id,
      props: withPluginDefaults(widget.props, next),
    });
  }

  return (
    <>
      <PluginPicker
        plugin={widget.plugin}
        plugins={plugins}
        fixed={!!sdk && !!widget.plugin}
        onChoose={choose}
        onReload={refresh}
      />
      {error ? (
        <small className="danger">{error}</small>
      ) : (
        manifest?.description && <small>{manifest.description}</small>
      )}
      {bind !== "none" && (
        <PluginTag
          bind={bind}
          value={widget.tag}
          catalog={catalog}
          onChange={(tag) => onChange({ ...widget, tag })}
        />
      )}
      {manifest?.native && (
        <SlotFields
          slots={manifest.native.slots}
          binds={widget.binds}
          catalog={catalog}
          onChange={(binds) => {
            const { binds: _old, ...rest } = widget;
            onChange(binds ? { ...rest, binds } : rest);
          }}
        />
      )}
      {manifest &&
        pluginFields(manifest).map((field) => (
          <PluginField
            key={field.key}
            field={field}
            value={widget.props[field.key] ?? field.fallback}
            onChange={(value, typing) => setProp(field.key, value, typing)}
          />
        ))}
      {!sdk && <FreeProps widget={widget} extra={extra} setProp={setProp} onChange={onChange} />}
      {sdk && (
        <BindControls
          widget={widget as Widget}
          keys={pluginBindableKeys(manifest).filter((key) => key !== "label")}
          titleOf={(key) =>
            pluginFields(manifest!).find((field) => field.key === key)?.title ?? key
          }
          catalog={catalog}
          onChange={(next) => onChange(next as Custom)}
        />
      )}
      {!manifest?.native && (
        <small>
          Install a widget folder from Add widget, or place{" "}
          <code>widgets/&lt;name&gt;/manifest.json</code> with <code>widget.js</code> beside it.
          Each installed widget appears in the palette. List every tag the plugin reads in the
          manifest <code>tags</code> field so the page stays scoped. They run sandboxed; writes use
          your account's normal permissions and are logged.
        </small>
      )}
    </>
  );
}

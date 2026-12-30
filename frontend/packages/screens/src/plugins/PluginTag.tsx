import { TagChoices } from "../widgets/TagChoices.tsx";
import type { Tag } from "@uptimehmi/model/tags.ts";

type Props = {
  /** What the plugin accepts: any tag, a writable one, or one type. */
  bind: string;
  value: string;
  catalog: readonly Tag[];
  onChange: (tag: string) => void;
};

/** The tag a plugin reads. */
export function PluginTag({ bind, value, catalog, onChange }: Props) {
  const tagChoices = catalog.filter((tag) =>
    bind === "none"
      ? false
      : bind === "writable"
        ? tag.writable
        : bind === "number" || bind === "boolean"
          ? tag.type === bind
          : true,
  );

  return (
    <label>
      {bind === "optional" ? "Tag (optional)" : "Tag"}
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        {bind === "optional" && <option value="">None</option>}
        {bind !== "optional" && !value && (
          <option value="" disabled>
            Choose a tag
          </option>
        )}
        {value && !tagChoices.some((t) => t.id === value) && (
          <option value={value} disabled>
            Missing tag
          </option>
        )}
        <TagChoices tags={tagChoices} />
      </select>
    </label>
  );
}

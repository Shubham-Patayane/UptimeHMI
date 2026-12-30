import type { Tag } from "@uptimehmi/model/tags.ts";

/** Inside a component, widgets may bind to its parameters as well as to concrete tags. */
export function ParamOptions({
  params,
  accept,
}: {
  params: readonly Tag[];
  accept: (tag: Tag) => boolean;
}) {
  const options = params.filter(accept);
  if (!options.length) return null;
  return (
    <optgroup label="Component parameters">
      {options.map((tag) => (
        <option key={tag.id} value={tag.id}>
          {tag.label} · {tag.id}
        </option>
      ))}
    </optgroup>
  );
}

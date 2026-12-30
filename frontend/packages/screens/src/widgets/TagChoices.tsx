import type { Tag } from "@uptimehmi/model/tags.ts";

/** One option for each tag: its name and unit. */
export function TagChoices({ tags }: { tags: readonly Tag[] }) {
  return tags.map((tag) => (
    <option key={tag.id} value={tag.id}>
      {tag.label}
      {tag.unit && ` (${tag.unit})`}
    </option>
  ));
}

/** Tags that projects of one server share. Twin of backend station/core/shared_tags.py. */
import type { Tag } from "./tags.ts";

export const shareLimit = 256;
export const sharedLimit = 64;
export const everyone = "all";

/** What this project offers: one of its tags, and the projects that may use it. */
export type Share = { tag: string; with: typeof everyone | string[] };
/** A tag of another project (`project`, `source`) that this one shows and uses. Always read-only. */
export type SharedTag = Omit<Tag, "writable"> & { project: string; source: string };

export const isShared = (tag: { id: string }) => tag.id.startsWith("sh_");

const projectId = /^[a-z0-9][a-z0-9_-]{0,39}$/;
const isProject = (value: unknown): value is string =>
  typeof value === "string" && projectId.test(value);
const isText = (value: unknown, max: number, min = 0): value is string =>
  typeof value === "string" &&
  value.length <= max &&
  value.trim().length >= min &&
  !/\p{Cc}/u.test(value);

function parseSharedTag(input: unknown): SharedTag {
  const tag = (input ?? {}) as Record<string, unknown>;
  const { id, source, project, label, unit, type } = tag;
  if (typeof id !== "string" || !/^sh_[A-Za-z0-9_]{1,60}$/.test(id))
    throw new Error("Tags from other projects need IDs of the form sh_name");
  if (!isProject(project) || typeof source !== "string")
    throw new Error(`${id}: choose a project and one of its tags`);
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(source) || isShared({ id: source }))
    throw new Error(`${id}: choose a tag that belongs to the other project itself`);
  if (!isText(label, 48, 1) || !isText(unit, 16)) throw new Error(`${id}: invalid label or unit`);
  if (type !== "number" && type !== "boolean") throw new Error(`${id}: choose number or boolean`);
  const min = type === "boolean" ? 0 : Number(tag.min);
  const max = type === "boolean" ? 1 : Number(tag.max);
  if (!Number.isFinite(min) || !Number.isFinite(max) || min >= max)
    throw new Error(`${id}: enter a valid display range: minimum below maximum`);
  return { id, label: label.trim(), unit: unit.trim(), type, min, max, project, source };
}

export function parseSharedTags(input: unknown): SharedTag[] {
  if (!Array.isArray(input) || input.length > sharedLimit)
    throw new Error(`Use up to ${sharedLimit} tags from other projects`);
  const parsed = input.map(parseSharedTag);
  if (new Set(parsed.map((tag) => tag.id)).size !== parsed.length)
    throw new Error("Tags from other projects need unique IDs");
  return parsed;
}

/** The read-only catalog entries of tags from other projects. */
export const sharedSignals = (tags: SharedTag[]): Tag[] =>
  tags.map(({ project: _project, source: _source, ...tag }) => ({ ...tag, writable: false }));

/** An entry whose tag was removed is dropped, so removing a tag also ends sharing it. */
export function parseShares(input: unknown, own: { id: string }[]): Share[] {
  if (!Array.isArray(input) || input.length > shareLimit)
    throw new Error(`Share up to ${shareLimit} tags`);
  const known = new Set(own.map((tag) => tag.id));
  const seen = new Set<string>();
  const parsed: Share[] = [];
  for (const share of input as Partial<Share>[]) {
    const tag = share?.tag;
    const projects: unknown = share?.with;
    if (typeof tag !== "string" || seen.has(tag)) throw new Error("Share each tag once");
    seen.add(tag);
    const listed = Array.isArray(projects) && projects.length > 0 && projects.every(isProject);
    if (projects !== everyone && !listed)
      throw new Error("Choose the projects that may use a shared tag");
    if (!known.has(tag)) continue;
    parsed.push({ tag, with: listed ? [...new Set(projects as string[])] : everyone });
  }
  return parsed;
}

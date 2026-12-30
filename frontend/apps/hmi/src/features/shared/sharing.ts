import { useEffect, useState } from "react";
import { everyone, type Share, type SharedTag } from "@uptimehmi/model/sharedTags.ts";
import type { Tag } from "@uptimehmi/model/tags.ts";
import { askServer } from "@uptimehmi/station-client/request.ts";

export type OtherProject = { id: string; name: string };
/** The tags one other project lets this project use. */
export type Offer = OtherProject & { tags: Omit<Tag, "writable">[] };
type Answer = { offers: Offer[]; projects: OtherProject[] };

const refreshMs = 5000;

/** What the other projects of this server offer, kept up to date while the page is open. */
export function useOffers(project: string) {
  const [answer, setAnswer] = useState<Answer>();
  const [error, setError] = useState("");
  useEffect(() => {
    let open = true;
    const load = () =>
      askServer<Answer>(`/api/shared-tags/${project}`)
        .then((next) => {
          if (!open) return;
          setAnswer(next);
          setError("");
        })
        .catch((err: Error) => open && setError(err.message));
    void load();
    const timer = setInterval(() => void load(), refreshMs);
    return () => {
      open = false;
      clearInterval(timer);
    };
  }, [project]);
  return { offers: answer?.offers, projects: answer?.projects ?? [], error };
}

const word = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");

/** An entry for a tag of another project. The ID is readable, because expressions use it. */
export function takeTag(from: OtherProject, tag: Offer["tags"][number], taken: string[]) {
  const wanted = `sh_${word(from.id)}_${word(tag.label) || "tag"}`.slice(0, 60);
  let id = wanted;
  for (let n = 2; taken.includes(id); n++) id = `${wanted.slice(0, 57)}_${n}`;
  const { label, unit, type, min, max } = tag;
  return { id, label, unit, type, min, max, project: from.id, source: tag.id } as SharedTag;
}

/** Names the projects of a share, such as "All projects" or "Line 1, Line 2". */
export function shareNames(share: Share, projects: OtherProject[]) {
  if (share.with === everyone) return "All projects";
  return share.with.map((id) => projects.find((item) => item.id === id)?.name ?? id).join(", ");
}

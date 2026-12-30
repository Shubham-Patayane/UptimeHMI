import { useState } from "react";
import type { Project } from "@uptimehmi/model/protocol.ts";
import type { Share, SharedTag } from "@uptimehmi/model/sharedTags.ts";
import type { Qualities, Tag, Values } from "@uptimehmi/model/tags.ts";
import { ErrorText } from "../../components/ErrorText.tsx";
import { SharedByProject } from "./SharedByProject.tsx";
import { TagsFromProjects } from "./TagsFromProjects.tsx";
import { useOffers } from "./sharing.ts";
import "./shared.css";

type Props = {
  /** The project's ID on the projects server. */
  project: string;
  /** Tags this project takes from others, and the ones it offers. */
  taken: SharedTag[];
  shares: Share[];
  /** Every tag of this project itself. */
  own: Tag[];
  online: boolean;
  values: Values;
  quality?: Qualities;
  save: (patch: Partial<Project>) => Promise<void>;
};

/** Tags that pass between the projects of one server: in on the left, out on the right. */
export function SharedTags({ project, taken, shares, own, online, values, quality, save }: Props) {
  const { offers, projects, error } = useOffers(project);
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState("");
  async function publish(patch: Partial<Project>) {
    setBusy(true);
    setRefused("");
    try {
      await save(patch);
    } catch (err) {
      setRefused((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <fieldset className="ua stack" aria-label="Tags of other projects" disabled={!online || busy}>
      <ErrorText as="p" banner>
        {refused || error}
      </ErrorText>
      <div className="ua-split">
        <TagsFromProjects
          taken={taken}
          offers={offers}
          values={values}
          quality={quality}
          save={(sharedTags) => publish({ sharedTags })}
        />
        <SharedByProject
          shares={shares}
          own={own}
          projects={projects}
          save={(next) => publish({ shares: next })}
        />
      </div>
    </fieldset>
  );
}

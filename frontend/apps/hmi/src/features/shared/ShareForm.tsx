import { useState, type SubmitEvent } from "react";
import { Save } from "lucide-react";
import { everyone, type Share } from "@uptimehmi/model/sharedTags.ts";
import type { Tag } from "@uptimehmi/model/tags.ts";
import { FormButtons } from "../../components/FormButtons.tsx";
import type { OtherProject } from "./sharing.ts";

type Props = {
  /** The tags to choose from. */
  tags: Tag[];
  /** The share being changed; without it the form makes a new one. */
  share?: Share;
  projects: OtherProject[];
  cancel: () => void;
  submit: (share: Share) => Promise<void>;
};

/** Chooses a tag and the projects that may read it. */
export function ShareForm({ tags, share, projects, cancel, submit }: Props) {
  const [tag, setTag] = useState(share?.tag ?? tags[0]?.id ?? "");
  const [all, setAll] = useState(!share || share.with === everyone);
  const [picked, setPicked] = useState<string[]>(
    share && share.with !== everyone ? (share.with as string[]) : [],
  );
  // A project that was deleted, or that this user may not see, keeps its tick.
  const hidden = picked.filter((id) => !projects.some((item) => item.id === id));
  const choices = [...projects, ...hidden.map((id) => ({ id, name: id }))];
  const pick = (id: string, on: boolean) =>
    setPicked((list) => (on ? [...list, id] : list.filter((item) => item !== id)));
  return (
    <form
      className="file"
      onSubmit={(event: SubmitEvent<HTMLFormElement>) => {
        event.preventDefault();
        void submit({ tag, with: all ? everyone : picked });
      }}
    >
      <label>
        Tag
        <select value={tag} disabled={!!share} onChange={(e) => setTag(e.target.value)}>
          {tags.map((item) => (
            <option key={item.id} value={item.id}>
              {item.label}
              {item.unit && ` (${item.unit})`}
            </option>
          ))}
        </select>
      </label>
      <label>
        Who may read it
        <select
          value={all ? "all" : "some"}
          onChange={(event) => setAll(event.target.value === "all")}
        >
          <option value="all">All projects on this server</option>
          <option value="some">Only the projects I choose</option>
        </select>
      </label>
      {!all && (
        <div className="shared-projects" role="group" aria-label="Projects">
          {choices.map((item) => (
            <label key={item.id}>
              <input
                type="checkbox"
                checked={picked.includes(item.id)}
                onChange={(event) => pick(item.id, event.target.checked)}
              />
              {item.name}
            </label>
          ))}
          {!choices.length && <small>There is no other project on this server yet.</small>}
        </div>
      )}
      <FormButtons
        submit={share ? "Save" : "Share"}
        icon={Save}
        disabled={!tag || (!all && !picked.length)}
        onCancel={cancel}
      />
    </form>
  );
}

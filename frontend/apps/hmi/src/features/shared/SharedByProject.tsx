import { useState } from "react";
import { CardHead } from "../../components/CardHead.tsx";
import { ArrowUpFromLine, Pencil, Plus, Trash2 } from "lucide-react";
import type { Share } from "@uptimehmi/model/sharedTags.ts";
import type { Tag } from "@uptimehmi/model/tags.ts";
import { Empty } from "../../components/Empty.tsx";
import { ShareForm } from "./ShareForm.tsx";
import { shareNames, type OtherProject } from "./sharing.ts";

type Props = {
  shares: Share[];
  own: Tag[];
  projects: OtherProject[];
  save: (shares: Share[]) => Promise<void>;
};

/** The tags this project lets others read, and which projects those are. */
export function SharedByProject({ shares, own, projects, save }: Props) {
  /** The tag being edited, "" for a new share. */
  const [editing, setEditing] = useState<string>();
  const free = own.filter((tag) => !shares.some((share) => share.tag === tag.id));
  const labelOf = (id: string) => own.find((tag) => tag.id === id)?.label ?? id;
  const form = (tags: Tag[], share?: Share) => (
    <ShareForm
      key={share?.tag ?? "new"}
      tags={tags}
      share={share}
      projects={projects}
      cancel={() => setEditing(undefined)}
      submit={async (next) => {
        await save(
          share ? shares.map((item) => (item === share ? next : item)) : [...shares, next],
        );
        setEditing(undefined);
      }}
    />
  );
  return (
    <section className="card" aria-label="Tags shared by this project">
      <CardHead icon={ArrowUpFromLine} title="Shared by this project">
        <button
          className="btn primary"
          disabled={editing !== undefined || !free.length}
          onClick={() => setEditing("")}
        >
          <Plus />
          Share a tag
        </button>
      </CardHead>
      {editing === "" && form(free)}
      {!shares.length && editing === undefined && (
        <Empty>Nothing is shared. Other projects see a tag only after you share it here.</Empty>
      )}
      {shares.map((share) =>
        editing === share.tag ? (
          form(
            own.filter((tag) => tag.id === share.tag),
            share,
          )
        ) : (
          <div className="setting" key={share.tag}>
            <span className="shared-name">
              {labelOf(share.tag)}
              <small>{shareNames(share, projects)}</small>
            </span>
            <div className="row">
              <button
                className="btn"
                aria-label={`Edit sharing of ${labelOf(share.tag)}`}
                onClick={() => setEditing(share.tag)}
              >
                <Pencil />
              </button>
              <button
                className="btn danger"
                aria-label={`Stop sharing ${labelOf(share.tag)}`}
                onClick={() => {
                  const question = `Stop sharing “${labelOf(share.tag)}”? Projects that use it get no more values.`;
                  if (confirm(question)) void save(shares.filter((item) => item !== share));
                }}
              >
                <Trash2 />
              </button>
            </div>
          </div>
        ),
      )}
    </section>
  );
}

import { ArrowDownToLine, Plus, Trash2 } from "lucide-react";
import { CardHead } from "../../components/CardHead.tsx";
import { sharedLimit, sharedSignals, type SharedTag } from "@uptimehmi/model/sharedTags.ts";
import type { Qualities, Values } from "@uptimehmi/model/tags.ts";
import { Empty } from "../../components/Empty.tsx";
import { UaReading } from "../opc/UaReadings.tsx";
import { takeTag, type Offer } from "./sharing.ts";

type Props = {
  taken: SharedTag[];
  /** Undefined until the server answered. */
  offers?: Offer[];
  values: Values;
  quality?: Qualities;
  save: (tags: SharedTag[]) => Promise<void>;
};

/** The tags this project uses from other projects, and the ones it may still add. */
export function TagsFromProjects({ taken, offers, values, quality, save }: Props) {
  const signals = sharedSignals(taken);
  const uses = (project: string, source: string) =>
    taken.some((tag) => tag.project === project && tag.source === source);
  const free = (offers ?? [])
    .map((offer) => ({ ...offer, tags: offer.tags.filter((tag) => !uses(offer.id, tag.id)) }))
    .filter((offer) => offer.tags.length);
  const nameOf = (id: string) => offers?.find((offer) => offer.id === id)?.name ?? id;
  return (
    <section className="card" aria-label="Tags from other projects">
      <CardHead icon={ArrowDownToLine} title="From other projects" note="Read only" />
      {!taken.length && (
        <Empty>
          {free.length
            ? "Add a tag below. Screens, alarms, scripts and calculated tags can then use it."
            : "No project shares a tag with this one yet. Open the other project and share a tag there."}
        </Empty>
      )}
      {taken.map((tag, i) => (
        <div className="setting" key={tag.id}>
          <span className="shared-name">
            {tag.label}
            <small>
              {nameOf(tag.project)} · <code>{tag.id}</code>
            </small>
          </span>
          <UaReading tag={signals[i]} value={values[tag.id]} quality={quality?.[tag.id]} />
          <button
            className="btn danger"
            aria-label={`Remove ${tag.label}`}
            onClick={() => {
              const question = `Remove “${tag.label}”? Screens, alarms and scripts that use it must be changed first.`;
              if (confirm(question)) void save(taken.filter((item) => item !== tag));
            }}
          >
            <Trash2 />
          </button>
        </div>
      ))}
      {free.map((offer) => (
        <div key={offer.id} role="group" aria-label={`Shared by ${offer.name}`}>
          <h4 className="shared-group">Shared by {offer.name}</h4>
          {offer.tags.map((tag) => (
            <div className="setting" key={tag.id}>
              <span className="shared-name">
                {tag.label}
                <small>
                  {tag.type === "boolean" ? "On/off" : `${tag.min}–${tag.max} ${tag.unit}`}
                </small>
              </span>
              <button
                className="btn"
                aria-label={`Add ${tag.label} from ${offer.name}`}
                disabled={taken.length >= sharedLimit}
                onClick={() => {
                  const ids = taken.map((item) => item.id);
                  void save([...taken, takeTag(offer, tag, ids)]);
                }}
              >
                <Plus />
                Add
              </button>
            </div>
          ))}
        </div>
      ))}
    </section>
  );
}

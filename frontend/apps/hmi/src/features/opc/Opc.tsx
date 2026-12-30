import { useRef, useState } from "react";
import { ListTree } from "lucide-react";
import {
  plcLabel,
  sourceEndpoints,
  tagEndpoint,
  tagLimit,
  type BrowseItem,
  type Mapping,
  type Source,
  type UaStatus,
} from "@uptimehmi/model/opc.ts";
import type { Program } from "@uptimehmi/model/program.ts";
import type { Project } from "@uptimehmi/model/protocol.ts";
import { limits, type Layout } from "@uptimehmi/model/screens.ts";
import type { Qualities, Tag, Values } from "@uptimehmi/model/tags.ts";
import { MappedTags } from "./MappedTags.tsx";
import { OpcBrowser } from "./OpcBrowser.tsx";
import { changeSource, mappingsFor, operatorPage } from "./opcProject.ts";
import { Endpoint } from "./Endpoint.tsx";
import { PlcPicker } from "./PlcPicker.tsx";
import { ownStatus } from "./plcState.ts";
import { MappingForm } from "./MappingForm.tsx";
import "./opc.css";

type Props = {
  source: Source;
  layout: Layout;
  program: Program;
  status?: UaStatus;
  at: number;
  online: boolean;
  values: Values;
  quality?: Qualities;
  /** The project's tags from elsewhere; screens may use them too. */
  others: Tag[];
  /** The project's ID on a projects server. */
  managed?: string;
  canDecide: boolean;
  connect: (enabled: boolean) => Promise<void>;
  save: (patch: Partial<Project>) => Promise<void>;
  openPage: (id: string) => void;
};

export function Opc(props: Props) {
  const { source, layout, program, online, status, values, others, save, openPage } = props;
  const { tags } = source;
  const editor = useRef<HTMLDivElement>(null);
  const [draft, setDraft] = useState<{ selected?: Mapping | BrowseItem; version: number }>({
    version: 0,
  });
  const plcs = sourceEndpoints(source);
  const [picked, setPicked] = useState(source.endpoint);
  // The PLC to browse. One that was removed meanwhile gives way to the first.
  const plc = plcs.includes(picked) ? picked : source.endpoint;
  const own = ownStatus(status, plc, source.endpoint);
  const [folder, setFolder] = useState<BrowseItem[]>([]);
  const [finding, setFinding] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  function edit(item?: Mapping | BrowseItem) {
    setDraft((previous) => ({ selected: item, version: previous.version + 1 }));
    setError("");
    if (item) {
      editor.current?.scrollIntoView({ block: "nearest" });
      requestAnimationFrame(() =>
        editor.current?.querySelector<HTMLInputElement>("input[name=label]")?.focus(),
      );
    }
  }

  function pickPlc(url: string) {
    setPicked(url);
    setFolder([]);
    setFinding(false);
    edit();
  }

  async function publish(patch: Partial<Project>) {
    setBusy(true);
    try {
      await save(patch);
    } finally {
      setBusy(false);
    }
  }

  async function remove(tag: Mapping) {
    setError("");
    try {
      const patch = changeSource(
        layout,
        source,
        { ...source, tags: tags.filter((t) => t !== tag) },
        program,
      );
      if (!confirm(`Remove “${tag.label}” from the station?`)) return;
      await publish(patch);
      if (draft.selected === tag) edit();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function generate(selected: Mapping[]) {
    setError("");
    try {
      const page = operatorPage(layout, selected);
      await publish({ layout: { ...layout, pages: [...layout.pages, page] } });
      openPage(page.id);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <fieldset
      className="ua stack"
      aria-label="OPC UA configuration"
      disabled={!online || !status || busy}
    >
      <Endpoint {...props} save={publish} />
      {plcs.length > 1 && <PlcPicker source={source} plc={plc} pick={pickPlc} />}
      <div className="ua-split">
        {online && own?.state === "online" ? (
          <OpcBrowser
            key={plc}
            plc={plcs.length > 1 ? plc : undefined}
            room={tagLimit - tags.length}
            tags={tags.filter((tag) => tagEndpoint(tag, source.endpoint) === plc)}
            pick={edit}
            addAll={async (found) => {
              const added = mappingsFor(found, [...tags, ...others]).map((tag) => ({
                ...tag,
                endpoint: plc,
              }));
              const next = [...tags, ...added];
              await publish(changeSource(layout, source, { ...source, tags: next }, program));
              setFinding(false);
            }}
            below={folder}
            setBelow={setFolder}
            finding={finding}
            setFinding={setFinding}
          />
        ) : (
          <section className="card ua-idle">
            <ListTree size={34} />
            <h3>Browse nodes</h3>
            <p>
              {status?.state === "online"
                ? `${plcLabel(source, plc)} is not connected.`
                : "Connect to the saved endpoint to explore its Objects folder."}{" "}
              Already know the NodeId? You can map it offline.
            </p>
          </section>
        )}
        <div ref={editor}>
          <MappingForm
            key={draft.version}
            selected={draft.selected}
            source={source}
            plc={plc}
            clear={() => edit()}
            submit={async (tag) => {
              const updating =
                draft.selected && "id" in draft.selected ? draft.selected : undefined;
              if (updating && !tags.includes(updating))
                throw new Error("Mappings changed. Select the tag again to edit it.");
              const next = updating ? tags.map((t) => (t.id === tag.id ? tag : t)) : [...tags, tag];
              await publish(changeSource(layout, source, { ...source, tags: next }, program));
              edit();
            }}
          />
        </div>
      </div>
      <MappedTags
        tags={tags}
        source={source}
        values={values}
        faults={status?.faults}
        full={layout.pages.length >= limits.pages}
        error={error}
        edit={edit}
        remove={(tag) => void remove(tag)}
        generate={(selected) => void generate(selected)}
      />
    </fieldset>
  );
}

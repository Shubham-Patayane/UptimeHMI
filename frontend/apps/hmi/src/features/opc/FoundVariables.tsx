import { useEffect, useMemo, useState } from "react";
import { CardHead } from "../../components/CardHead.tsx";
import { ArrowLeft, ListPlus, Search } from "lucide-react";
import { tagLimit, type FoundItem, type FoundPage, type Mapping } from "@uptimehmi/model/opc.ts";
import { api } from "@uptimehmi/station-client/connection.ts";
import { Empty } from "../../components/Empty.tsx";
import { plcQuery } from "./plcQuery.ts";

/** Rows drawn at once; the search field reaches the others. */
const shownLimit = 300;

/** Every variable below one folder of the PLC, to be ticked and added together. */
export function FoundVariables({
  node,
  plc,
  room,
  folder,
  tags,
  add,
  close,
}: {
  node: string;
  /** The PLC to search, in a project with several. */
  plc?: string;
  /** How many more tags the project can hold. */
  room: number;
  folder: string;
  tags: Mapping[];
  add: (items: FoundItem[]) => Promise<void>;
  close: () => void;
}) {
  const [page, setPage] = useState<FoundPage>();
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());

  useEffect(() => {
    let ignore = false;
    api<FoundPage>(`opc/variables?${plcQuery(node, plc)}`)
      .then((result) => !ignore && setPage(result))
      .catch((err) => !ignore && setError((err as Error).message));
    return () => {
      ignore = true;
    };
  }, [node, plc]);

  const mapped = useMemo(() => new Set(tags.map((tag) => tag.node)), [tags]);
  const items = page?.items ?? [];
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  const matches = items.filter((item) => {
    const text = `${item.path} ${item.label} ${item.node}`.toLowerCase();
    return words.every((word) => text.includes(word));
  });
  const free = matches.filter((item) => !mapped.has(item.node));
  const chosen = items.filter((item) => picked.has(item.node) && !mapped.has(item.node));
  const all = free.length > 0 && free.every((item) => picked.has(item.node));

  function pick(list: FoundItem[], on: boolean) {
    const next = new Set(picked);
    for (const { node: id } of list)
      if (on) next.add(id);
      else next.delete(id);
    setPicked(next);
  }

  return (
    <section className="card ua-found" aria-label="Found variables">
      <CardHead icon={Search} title={<>Variables in {folder}</>}>
        <button className="btn" onClick={close}>
          <ArrowLeft />
          Back to folders
        </button>
      </CardHead>
      {!page && !error && <Empty>Searching the PLC. This can take up to 20 seconds…</Empty>}
      {error && <Empty error>{error}</Empty>}
      {page && !items.length && <Empty>No number or on/off variables in this folder.</Empty>}
      {!!items.length && (
        <>
          <div className="ua-path row">
            <input
              type="search"
              aria-label="Search variables"
              placeholder={`Search ${items.length} variables`}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <button className="link" disabled={!free.length} onClick={() => pick(free, !all)}>
              {all ? "Clear" : "Select"} all {free.length}
            </button>
          </div>
          <div className="ua-tree">
            {matches.slice(0, shownLimit).map((item) => {
              const known = mapped.has(item.node);
              return (
                <label className="setting" key={item.node}>
                  <input
                    type="checkbox"
                    checked={known || picked.has(item.node)}
                    disabled={known}
                    onChange={(e) => pick([item], e.target.checked)}
                  />
                  <span>
                    {item.label}
                    <small>{item.path || item.node}</small>
                  </span>
                  <small>
                    {known ? "Mapped" : [item.type, item.unit].filter(Boolean).join(" ")}
                  </small>
                </label>
              );
            })}
            {!matches.length && <Empty>Nothing matches “{search}”.</Empty>}
            {matches.length > shownLimit && (
              <Empty>
                Showing the first {shownLimit} of {matches.length}. Search to narrow the list.
              </Empty>
            )}
          </div>
          <div className="ua-found-foot">
            <p>
              {chosen.length > room
                ? `A project holds ${tagLimit} OPC UA tags. You can add ${room} more.`
                : "Added as read-only. Allow writing, or change the name and range, afterwards with Edit."}
              {page!.truncated &&
                " The PLC holds more than this search covers: open a folder and search there."}
              {page!.skipped > 0 &&
                ` ${page!.skipped} left out: they are text, a list, or have no value now.`}
            </p>
            <button
              className="btn primary"
              disabled={!chosen.length || chosen.length > room}
              onClick={() => {
                setError("");
                add(chosen).catch((err) => setError((err as Error).message));
              }}
            >
              <ListPlus />
              Add {chosen.length || ""} {chosen.length === 1 ? "tag" : "tags"}
            </button>
          </div>
        </>
      )}
    </section>
  );
}

import { useEffect, useState } from "react";
import { CardHead } from "../../components/CardHead.tsx";
import { ArrowUp, ChevronRight, Folder, ListTree, Plus, RefreshCw, Search } from "lucide-react";
import type { BrowseItem, BrowsePage, FoundItem, Mapping } from "@uptimehmi/model/opc.ts";
import { api } from "@uptimehmi/station-client/connection.ts";
import { Empty } from "../../components/Empty.tsx";
import { FoundVariables } from "./FoundVariables.tsx";
import { plcQuery } from "./plcQuery.ts";

const objects: BrowseItem = { node: "ns=0;i=85", label: "Objects", folder: true };

export function OpcBrowser({
  plc,
  room,
  tags,
  pick,
  addAll,
  below,
  setBelow,
  finding,
  setFinding,
}: {
  /** The PLC to browse, in a project with several. */
  plc?: string;
  /** How many more tags the project can hold. */
  room: number;
  /** The mapped tags of this PLC. */
  tags: Mapping[];
  pick: (item: BrowseItem) => void;
  /** Maps several found variables at once. */
  addAll: (items: FoundItem[]) => Promise<void>;
  /** The open folders below Objects. Kept by the page, because saving a tag reconnects this list. */
  below: BrowseItem[];
  setBelow: (below: BrowseItem[]) => void;
  /** Whether all variables below the open folder are listed. Kept by the page for the same reason. */
  finding: boolean;
  setFinding: (finding: boolean) => void;
}) {
  const path = [objects, ...below];
  const [page, setPage] = useState<BrowsePage>();
  const [error, setError] = useState("");
  const current = path.at(-1)!;
  const loading = !page && !error;

  useEffect(() => {
    if (finding) return;
    let ignore = false;
    api<BrowsePage>(`opc/browse?${plcQuery(current.node, plc)}`)
      .then((result) => {
        if (!ignore) setPage(result);
      })
      .catch((err) => {
        if (!ignore) setError(err.message);
      });
    return () => {
      ignore = true;
    };
  }, [current.node, below, finding, plc]);

  function navigate(next: BrowseItem[]) {
    setError("");
    setPage(undefined);
    setBelow(next.slice(1));
  }

  if (finding)
    return (
      <FoundVariables
        node={current.node}
        plc={plc}
        room={room}
        folder={current.label}
        tags={tags}
        add={addAll}
        close={() => setFinding(false)}
      />
    );
  return (
    <section className="card">
      <CardHead icon={ListTree} title="Browse nodes">
        <button
          className="btn"
          disabled={loading}
          title="List every variable in this folder and the folders below it"
          onClick={() => setFinding(true)}
        >
          <Search />
          Find all
        </button>
        <button
          className="btn"
          aria-label="Refresh folder"
          disabled={loading}
          onClick={() => navigate([...path])}
        >
          <RefreshCw />
        </button>
      </CardHead>
      <div className="ua-path row">
        <button
          className="btn"
          aria-label="Parent folder"
          disabled={loading || path.length === 1}
          onClick={() => navigate(path.slice(0, -1))}
        >
          <ArrowUp />
        </button>
        {path.length > 1 && (
          <button className="link" disabled={loading} onClick={() => navigate([objects])}>
            Objects /
          </button>
        )}
        {path.length > 2 && "… / "}
        {current.label}
      </div>
      <div className="ua-tree">
        {error && <Empty error>{error.replace(/\.?$/, ".")} Try a manual NodeId.</Empty>}
        {loading && <Empty>Loading nodes…</Empty>}
        {page && !page.items.length && <Empty>No nodes in this folder.</Empty>}
        {page?.items.map((item, index) => {
          const mapped = tags.some((t) => t.node === item.node);
          return (
            <button
              className="setting"
              key={`${index}-${item.node}`}
              disabled={!item.folder && mapped}
              onClick={() => (item.folder ? navigate([...path, item]) : pick(item))}
            >
              {item.folder ? <Folder size={17} /> : <Plus size={17} />}
              <span>
                {item.label}
                <small>{item.node}</small>
              </span>
              {item.folder ? (
                <ChevronRight size={16} />
              ) : (
                <small>{mapped ? "Mapped" : (item.type ?? "Set type")}</small>
              )}
            </button>
          );
        })}
        {page?.truncated && (
          <Empty>Partial results. Enter a NodeId manually for unlisted variables.</Empty>
        )}
      </div>
    </section>
  );
}

import { toggled } from "@uptimehmi/model/lists.ts";
import { useState } from "react";
import { ChartNoAxesCombined, Download } from "lucide-react";
import type { Sample } from "@uptimehmi/model/records.ts";
import { emptySource, sourceEndpoints, type Mapping, type Source } from "@uptimehmi/model/opc.ts";
import { tags, type Tag } from "@uptimehmi/model/tags.ts";
import { stamp } from "@uptimehmi/model/time.ts";
import { samplesCsv, series } from "./history.ts";
import { clampSpan, covers, latest, nextSlot, type Span } from "./trendMath.ts";
import { opcLabel, originLabel } from "../TagOptions.tsx";
import { formatValue } from "../layout/format.ts";
import { PenChart } from "./PenChart.tsx";
import { PenList } from "./PenList.tsx";
import { TrendQuery, type Archive } from "./TrendQuery.tsx";
import { TrendTools } from "./TrendTools.tsx";
import "./trend.css";

function download(samples: Sample[], source?: Source) {
  const a = document.createElement("a");
  const name = source ? opcLabel(source).toLowerCase().replaceAll(" ", "-") : "simulator";
  a.download = `uptimehmi-${name}.csv`;
  a.href = URL.createObjectURL(
    new Blob([samplesCsv(samples, source?.tags ?? tags)], { type: "text/csv" }),
  );
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

function reading(tag: Tag, samples: Sample[]) {
  const value = latest(series(samples.slice(-1), tag).points);
  return value === null ? "—" : `${formatValue(tag, value)} ${tag.unit}`.trimEnd();
}

/** The Trends page: a chart of up to eight tags, with the list to choose them from beside it. */
export function Trend({ history, source = emptySource }: { history: Sample[]; source?: Source }) {
  const catalog: (Tag | Mapping)[] = [...tags, ...source.tags].filter((t) => t.type === "number");
  const [chosen, setChosen] = useState<{ id: string; slot: number }[]>(() =>
    catalog.length ? [{ id: catalog[0].id, slot: 0 }] : [],
  );
  const [hidden, setHidden] = useState<string[]>([]);
  const [normal, setNormal] = useState(false);
  const [zoom, setZoom] = useState<Span | null>(null);
  const [minutes, setMinutes] = useState(15);
  const [archive, setArchive] = useState<Archive | null>(null);
  const rows = archive?.rows ?? history;
  const start = (archive?.end ?? rows.at(-1)?.at ?? 0) - 60000 * minutes;
  const samples = rows.filter((s) => s.at >= start);
  const pens = chosen.flatMap((c) => {
    const tag = catalog.find((t) => t.id === c.id);
    return tag ? [{ tag, slot: c.slot }] : [];
  });
  const shown = pens.filter((p) => !hidden.includes(p.tag.id));
  const bounds = { from: samples[0]?.at ?? 0, to: samples.at(-1)?.at ?? 0 };
  const span = zoom ? clampSpan(zoom, bounds) : bounds;
  const zoomed = Boolean(zoom) && !covers(span, bounds);
  const inView = samples.filter((s) => s.at >= span.from && s.at <= span.to);
  const plcs = sourceEndpoints(source);
  const opcPens = pens.filter((p) => "node" in p.tag);
  const simulatorPens = pens.length > opcPens.length;

  function toggle(tag: Tag) {
    const on = chosen.some((c) => c.id === tag.id);
    if (on) setHidden(hidden.filter((id) => id !== tag.id));
    setChosen(
      on
        ? chosen.filter((c) => c.id !== tag.id)
        : [...chosen, { id: tag.id, slot: nextSlot(chosen.map((c) => c.slot)) }],
    );
  }
  const hide = ({ id }: Tag) => setHidden(toggled(hidden, id));
  const view = (next: Span) => setZoom(covers(next, bounds) ? null : next);

  return (
    <section className="card trend full">
      <div className="card-head">
        <h3>
          <ChartNoAxesCombined />
          {archive ? "Recorded trend" : "Live trend"}
        </h3>
        <div className="row">
          <TrendQuery
            recorded={!!archive}
            onArchive={(next) => {
              setArchive(next);
              setZoom(null);
            }}
          />
          <select
            aria-label="Time window"
            value={minutes}
            onChange={(e) => {
              setMinutes(Number(e.target.value));
              setZoom(null);
            }}
          >
            {[1, 5, 15, 60].map((m) => (
              <option key={m} value={m}>
                {m} min
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="trend-body">
        <div className="trend-main">
          {pens.length > 0 && (
            <TrendTools
              span={span}
              bounds={bounds}
              zoomed={zoomed}
              normal={normal}
              onView={view}
              onReset={() => setZoom(null)}
              onNormal={setNormal}
            />
          )}
          {!pens.length ? (
            <p className="empty">Choose one or more tags to plot.</p>
          ) : archive && !samples.length ? (
            <p className="empty">No samples in this window.</p>
          ) : !shown.length ? (
            <p className="empty">
              All chosen tags are hidden. Select an eye in the list to show one.
            </p>
          ) : (
            <PenChart
              samples={samples}
              pens={shown}
              normal={normal}
              span={span}
              bounds={bounds}
              onView={view}
            />
          )}
          {inView.length > 0 && (
            <div className="trend-range mono">
              <span>
                {stamp(span.from)} – {stamp(span.to)}
              </span>
              <span>
                {inView.length} samples{zoomed && " in zoom"}
              </span>
            </div>
          )}
        </div>
        <PenList
          tags={catalog.map((tag) => ({
            tag,
            group: originLabel(tag, source),
            address: "node" in tag ? tag.node : tag.id,
            reading: reading(tag, samples),
            slot: chosen.find((c) => c.id === tag.id)?.slot,
            hidden: hidden.includes(tag.id),
          }))}
          onToggle={toggle}
          onHide={hide}
        />
      </div>
      {pens.length > 0 && (
        <div className="toolbar trend-export">
          <small>
            {opcPens.length > 0 &&
              `${opcLabel(source)} · ${plcs.length > 1 ? `${plcs.length} PLCs` : source.endpoint} · `}
            Each CSV includes all tags from its source only. Gaps indicate unavailable readings.
          </small>
          {simulatorPens && (
            <button className="btn" disabled={!samples.length} onClick={() => download(samples)}>
              <Download />
              Simulator CSV
            </button>
          )}
          {opcPens.length > 0 && (
            <button
              className="btn"
              disabled={!samples.length}
              onClick={() => download(samples, source)}
            >
              <Download />
              {opcLabel(source)} CSV
            </button>
          )}
        </div>
      )}
    </section>
  );
}

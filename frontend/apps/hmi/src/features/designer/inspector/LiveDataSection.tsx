import { plcLabel, tagEndpoint, type Mapping, type Source } from "@uptimehmi/model/opc.ts";
import type { Tag } from "@uptimehmi/model/tags.ts";
import { stamp } from "@uptimehmi/model/time.ts";
import { trendWindow } from "@uptimehmi/screens/layout/trend.ts";
import type { ScreenEnv } from "@uptimehmi/screens/stage/draw.tsx";
import { originLabel } from "@uptimehmi/screens/TagOptions.tsx";
import { PanelTrend } from "@uptimehmi/screens/widgets/instrumentFaces.tsx";
import { UaReading } from "../../opc/UaReadings.tsx";
import { InspectorRow } from "./InspectorRow.tsx";
import { InspectorSection } from "./InspectorSection.tsx";

const minutes = 5;

/** With several PLCs, the name of the one the tag comes from. */
function sourceName(tag: Tag, source: Source) {
  const origin = originLabel(tag, source);
  return source.endpoints?.length && origin.startsWith("OPC UA")
    ? plcLabel(source, tagEndpoint(tag as Mapping, source.endpoint))
    : origin;
}

/** When the value last moved: the PLC's own time for it, or else what the recorded readings show. */
function lastChange(tag: Tag, { history, at, quality }: ScreenEnv) {
  const reported = quality?.[tag.id]?.sourceAt;
  if (reported) return stamp(reported);
  const { samples } = trendWindow(history, tag, at, minutes);
  const readings = samples.filter((row) => row.values[tag.id] !== undefined);
  const index = readings.findLastIndex(
    (row, i) => i > 0 && row.values[tag.id] !== readings[i - 1].values[tag.id],
  );
  return index < 0 ? `Not in the last ${minutes} min` : stamp(readings[index].at);
}

/** What the tag of a widget reads at this moment, and where that comes from. */
export function LiveDataSection({ tag, live }: { tag: Tag; live: ScreenEnv }) {
  const value = live.values[tag.id];
  const quality = live.quality?.[tag.id];
  return (
    <InspectorSection title="Live data">
      {tag.type === "number" ? (
        <PanelTrend tag={tag} value={value} minutes={minutes} feed={live} />
      ) : (
        <InspectorRow name="Now">
          <UaReading tag={tag} value={value} fault={live.status.faults[tag.id]} quality={quality} />
        </InspectorRow>
      )}
      <InspectorRow name="Source">
        <output>{sourceName(tag, live.source)}</output>
      </InspectorRow>
      {quality && (
        <InspectorRow name="Quality">
          <output className={quality.good && !quality.stale ? undefined : "danger"}>
            {quality.stale ? "Stale" : quality.status}
          </output>
        </InspectorRow>
      )}
      <InspectorRow name="Last change">
        <output>{lastChange(tag, live)}</output>
      </InspectorRow>
    </InspectorSection>
  );
}

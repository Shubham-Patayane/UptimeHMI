import { useId } from "react";
import type { Tag, Value } from "@uptimehmi/model/tags.ts";
import { formatValue } from "../../layout/format.ts";

/** Vertical sight glass: liquid height follows the bound tag's share of its range. */
export function Sightglass({ tag, value }: { tag?: Tag; value?: Value }) {
  const clip = useId();
  const numeric =
    typeof value === "number" && Number.isFinite(value) && !!tag && tag.max !== tag.min;
  const share =
    numeric && tag ? Math.min(1, Math.max(0, (value - tag.min) / (tag.max - tag.min))) : 0;
  const fill = Math.round(share * 100);
  const reading =
    numeric && tag ? `${formatValue(tag, value)}${tag.unit ? ` ${tag.unit}` : ""}` : "—";
  return (
    <div className="sb-sightglass">
      <svg viewBox="0 0 80 160" aria-hidden="true">
        <rect x="22" y="8" width="36" height="132" rx="8" className="sb-sightglass-tube" />
        <clipPath id={clip}>
          <rect x="26" y="12" width="28" height="124" rx="6" />
        </clipPath>
        <rect
          x="26"
          y={12 + 124 * (1 - share)}
          width="28"
          height={124 * share}
          className="sb-sightglass-liquid"
          clipPath={`url(#${clip})`}
        />
        <rect x="22" y="8" width="36" height="132" rx="8" className="sb-sightglass-rim" />
        <line x1="18" y1="28" x2="62" y2="28" className="sb-sightglass-mark" />
        <line x1="18" y1="74" x2="62" y2="74" className="sb-sightglass-mark" />
        <line x1="18" y1="120" x2="62" y2="120" className="sb-sightglass-mark" />
        <rect x="30" y="140" width="20" height="12" rx="2" className="sb-sightglass-base" />
      </svg>
      <div className="sb-sightglass-read">
        <strong>{reading}</strong>
        <small>{fill}%</small>
      </div>
    </div>
  );
}

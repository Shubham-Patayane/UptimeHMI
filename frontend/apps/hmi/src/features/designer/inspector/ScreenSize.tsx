import { screenSizes, type Page } from "@uptimehmi/model/screens.ts";
import { PageScaling } from "../PageScaling.tsx";
import { ScreenPresets } from "../SizeButtons.tsx";
import { InspectorSection } from "./InspectorSection.tsx";
import { SizeFields } from "./SizeFields.tsx";

type Props = {
  page: Page;
  onResize: (width: number, height: number) => void;
  onScaling: (scaling: Page["scaling"]) => void;
};

/** The design size of a page and how it fills the window. */
export function ScreenSize({ page, onResize, onScaling }: Props) {
  return (
    <InspectorSection title="Screen size">
      <label>
        Preset
        <select
          value={`${page.width}x${page.height}`}
          onChange={(e) => {
            const [width, height] = e.target.value.split("x").map(Number);
            onResize(width, height);
          }}
        >
          {!screenSizes.some(([w, h]) => w === page.width && h === page.height) && (
            <option value={`${page.width}x${page.height}`}>
              Custom · {page.width} · {page.height}
            </option>
          )}
          {screenSizes.map(([w, h]) => (
            <option key={`${w}x${h}`} value={`${w}x${h}`}>
              {w} · {h}
            </option>
          ))}
        </select>
      </label>
      <SizeFields size={page} onChange={onResize} />
      <div className="sb-prop">
        <span>Viewport</span>
        <ScreenPresets
          width={page.width}
          height={page.height}
          onChange={(s) => onResize(s.width, s.height)}
        />
      </div>
      <PageScaling value={page.scaling} onChange={onScaling} />
      <small>
        This is the size you draw at; shrinking it pulls widgets inside. For tablets and phones keep
        the size and set Scaling to Reflow.
      </small>
    </InspectorSection>
  );
}

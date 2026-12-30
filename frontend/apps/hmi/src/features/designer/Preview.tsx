import type { ReactNode } from "react";
import { LockKeyhole } from "lucide-react";
import type { Page, ScreenTheme, Template, Widget } from "@uptimehmi/model/screens.ts";
import type { Values } from "@uptimehmi/model/tags.ts";
import { Canvas } from "@uptimehmi/screens/stage/Canvas.tsx";
import { previewWidths, scalingLabels, type PreviewDevice } from "./previewDevices.ts";

export function Preview({
  page,
  template,
  values,
  render,
  theme,
  device = "desktop",
  onAdapt,
}: {
  page: Page;
  template: Template | null;
  values: Values;
  render: (widget: Widget) => ReactNode;
  theme?: ScreenTheme;
  device?: PreviewDevice;
  /** Makes the page restack on small screens. */
  onAdapt: () => void;
}) {
  const width = device === "desktop" ? undefined : previewWidths[device];
  const canvas = (
    <Canvas page={page} template={template} values={values} render={render} theme={theme} />
  );
  return (
    <div className="sb-preview">
      <div className="sb-row">
        <span className="mono">
          {width ? `${width} px wide` : `${page.width} × ${page.height}`} ·{" "}
          {scalingLabels[page.scaling ?? "fit-width"]}
        </span>
        {width && page.scaling !== "reflow" && (
          <>
            <span>This page only shrinks on small screens.</span>
            <button type="button" className="btn" onClick={onAdapt}>
              Rearrange it for small screens
            </button>
          </>
        )}
        <small className="sb-row">
          <LockKeyhole size={14} />
          Preview · Layers follow live tags · Controls disabled
        </small>
      </div>
      <div className="sb-workspace">
        {width ? (
          <div className="sb-device" style={{ width }}>
            {canvas}
          </div>
        ) : (
          canvas
        )}
      </div>
    </div>
  );
}

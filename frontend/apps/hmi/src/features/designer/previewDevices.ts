import type { ReflowDevice, Scaling } from "@uptimehmi/model/screens.ts";

export type PreviewDevice = "desktop" | ReflowDevice;
export const previewWidths: Record<ReflowDevice, number> = { tablet: 768, phone: 390 };

export const scalingLabels: Record<Scaling, string> = {
  "fit-width": "Fit width",
  fit: "Fit screen",
  fixed: "Actual size",
  reflow: "Reflow",
};

import { scalingLabels } from "./previewDevices.ts";
import { scalings, type Scaling } from "@uptimehmi/model/screens.ts";

const hints: Record<Scaling, string> = {
  "fit-width": "Panels scale the screen to their width and scroll down.",
  fit: "Panels show the whole screen without scrolling.",
  fixed: "Panels show the screen 1:1 and scroll when it is larger.",
  reflow:
    "Wide panels show the whole screen; tablets and phones restack the widgets into columns. Check it with the tablet and phone previews.",
};

export function PageScaling({
  value,
  onChange,
}: {
  value: Scaling | undefined;
  onChange: (scaling: Scaling) => void;
}) {
  const current = value ?? "fit-width";
  return (
    <>
      <label>
        Scaling
        <select
          value={current}
          onChange={(e) => {
            const next = scalings.find((s) => s === e.target.value);
            if (next) onChange(next);
          }}
        >
          {scalings.map((s) => (
            <option key={s} value={s}>
              {scalingLabels[s]}
            </option>
          ))}
        </select>
      </label>
      <small>{hints[current]}</small>
    </>
  );
}

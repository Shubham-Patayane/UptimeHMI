import { projectFonts, valueFonts, type Layout } from "@uptimehmi/model/screens.ts";
import { FontOption } from "./FontOption.tsx";
import { InspectorSection } from "./InspectorSection.tsx";

/** The fonts of every screen in the project. */
export function ProjectFonts({
  layout,
  onChange,
}: {
  layout: Layout;
  onChange: (next: Layout) => void;
}) {
  return (
    <InspectorSection title="Project fonts">
      <label>
        Screen font
        <select
          value={layout.font ?? "inter"}
          onChange={(e) => {
            const font = projectFonts.find((f) => f === e.target.value) ?? "inter";
            const { font: _, ...rest } = layout;
            onChange(font === "inter" ? rest : { ...rest, font });
          }}
        >
          {projectFonts.map((f) => (
            <FontOption key={f} font={f} text={f === "inter" ? "Inter (default)" : undefined} />
          ))}
        </select>
      </label>
      <label>
        Numbers
        <select
          value={layout.valueFont ?? "theme"}
          onChange={(e) => {
            const valueFont = valueFonts.find((f) => f === e.target.value) ?? "theme";
            const { valueFont: _, ...rest } = layout;
            onChange(valueFont === "theme" ? rest : { ...rest, valueFont });
          }}
        >
          {valueFonts.map((f) =>
            f === "theme" ? (
              <option key={f} value={f}>
                Same as the screen font
              </option>
            ) : (
              <FontOption key={f} font={f} />
            ),
          )}
        </select>
      </label>
      <small>
        Widgets set to the project font use these; a number font sets readings apart, e.g. mono
        figures.
      </small>
    </InspectorSection>
  );
}

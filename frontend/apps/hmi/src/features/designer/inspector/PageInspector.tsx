import { limits } from "@uptimehmi/model/screens.ts";
import { InspectorSection } from "./InspectorSection.tsx";
import { PageActions } from "./PageActions.tsx";
import { PageTemplate } from "./PageTemplate.tsx";
import { ProjectFonts } from "./ProjectFonts.tsx";
import { ScreenSize } from "./ScreenSize.tsx";
import { ThemeSection } from "./ThemeSection.tsx";
import type { InspectorScope } from "./scope.ts";

/** Properties of the page, plus the fonts and theme of the whole project. */
export function PageInspector({ scope }: { scope: InspectorScope }) {
  const { page, current, change, updatePage, resizeScreen } = scope;
  return (
    <>
      <InspectorSection title="Name">
        <label>
          Page name
          <input
            maxLength={limits.name}
            value={page.name}
            onChange={(e) => updatePage({ name: e.target.value }, "", true)}
          />
        </label>
      </InspectorSection>
      <PageTemplate scope={scope} />
      <ProjectFonts layout={current} onChange={(next) => change(next, page.id, "")} />
      <ThemeSection
        theme={current.theme}
        onChange={(theme, typing) => {
          const { theme: _, ...rest } = current;
          change(theme ? { ...rest, theme } : rest, page.id, "", typing);
        }}
      />

      <ScreenSize
        page={page}
        onResize={resizeScreen}
        onScaling={(scaling) => updatePage({ scaling }, "")}
      />
      <PageActions scope={scope} />
    </>
  );
}

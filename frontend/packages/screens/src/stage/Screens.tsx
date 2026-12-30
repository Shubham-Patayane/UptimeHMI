import { useMemo, useState, type CSSProperties } from "react";
import { House } from "lucide-react";
import type { Layout } from "@uptimehmi/model/screens.ts";
import type { Source } from "@uptimehmi/model/opc.ts";
import type { Alarm } from "@uptimehmi/model/records.ts";
import { tags, type Value, type Values } from "@uptimehmi/model/tags.ts";
import { screenTranslator } from "@uptimehmi/model/translations.ts";
import type { Role } from "@uptimehmi/model/protocol.ts";
import { Canvas } from "./Canvas.tsx";
import { DialogModal } from "./DialogModal.tsx";
import { TrendModal } from "./TrendModal.tsx";
import { useConfirm } from "./useConfirm.tsx";
import type { Ack } from "../widgets/extraWidgets.tsx";
import { ScreenText } from "../layout/translations.ts";
import { screenFontVars } from "../layout/variants.ts";
import type { TrendFeed } from "../layout/trend.ts";
import { renderScreenWidget, type ScreenContext, type ScreenEnv } from "./draw.tsx";
import "../css/fonts.css";
import "../css/screens.css";

type Props = TrendFeed & {
  layout: Layout;
  source: Source;
  pageId: string;
  setPageId: (id: string) => void;
  values: Values;
  visible: boolean;
  startup: boolean;
  runtime: boolean;
  canWrite: boolean;
  /** Why manual PLC writes are blocked (a client PC hosts a run); PLC controls are disabled with this as tooltip. */
  plcLock?: string;
  onWrite: (id: string, value: Value) => Promise<void>;
  /** Project preset names, in order, for preset pickers. */
  presets?: readonly string[];
  /** Loads a preset by index; omitted when this account or station mode may not load presets. */
  onApply?: (index: number) => Promise<void>;
  openPage: (id: string) => void;
  alarms?: Alarm[];
  /** Omitted for accounts that may not acknowledge, which leaves alarm-list Ack buttons disabled. */
  onAck?: Ack;
  /** The panel language; screen text follows the layout's translations into it. */
  lang?: string;
  role?: Role;
};

export function Screens({
  layout,
  source,
  pageId,
  setPageId,
  values,
  visible,
  startup,
  runtime,
  canWrite,
  plcLock = "",
  onWrite,
  openPage,
  alarms = [],
  onAck,
  lang = "en",
  presets = [],
  onApply,
  role,
  ...feed
}: Props) {
  const [dialogPageId, setDialogPageId] = useState<string | null>(null);
  const [trendTag, setTrendTag] = useState("");
  const { confirm, question } = useConfirm(visible);
  const text = useMemo(
    () => ({ lang, tr: screenTranslator(layout.translations, lang) }),
    [layout.translations, lang],
  );
  const { pages } = layout;
  let page = pages[0];
  if (!startup) page = pages.find((item) => item.id === pageId) ?? pages[0];

  const dialogPage = visible ? pages.find((item) => item.id === dialogPageId) : undefined;
  const trended = visible && [...tags, ...source.tags].find((tag) => tag.id === trendTag);
  const write = canWrite ? onWrite : undefined;
  const env: ScreenEnv = {
    layout,
    source,
    values,
    plcLock,
    presets,
    alarms,
    role,
    onApply,
    ...feed,
  };
  // `trail` lists the pages and components already on screen around this widget, so embeds and instances never
  // recurse into themselves, even in an unsaved draft.
  function render(widget: Parameters<typeof renderScreenWidget>[0], ctx: ScreenContext) {
    return renderScreenWidget(widget, ctx, env);
  }
  const live = (current: string) => ({
    layout,
    current,
    write,
    ack: onAck,
    popup: setDialogPageId,
    trend: setTrendTag,
    confirm,
    trail: [current],
  });
  const fonts = screenFontVars(layout) as CSSProperties;
  return (
    <ScreenText.Provider value={text}>
      {visible && (
        <fieldset
          className="sb-screens"
          style={fonts}
          aria-label={startup ? "Overview" : "Operator screens"}
        >
          {!startup && !runtime && (
            <div className="sb-tools">
              <div className="sb-pages" role="group" aria-label="Screen pages">
                {pages.map((item) => (
                  <button
                    type="button"
                    key={item.id}
                    aria-pressed={item === page}
                    onClick={() => setPageId(item.id)}
                  >
                    {item === pages[0] && <House size={14} aria-label="Startup page" />}
                    {text.tr(item.name)}
                  </button>
                ))}
              </div>
            </div>
          )}
          <Canvas
            key={page.id}
            page={page}
            values={values}
            template={page.useTemplate ? layout.template : null}
            theme={layout.theme}
            render={(widget) => render(widget, { ...live(page.id), navigate: openPage })}
          />
        </fieldset>
      )}
      {dialogPage && (
        <DialogModal
          page={dialogPage}
          fonts={fonts}
          theme={layout.theme}
          values={values}
          onClose={() => setDialogPageId(null)}
          render={(widget) =>
            render(widget, {
              ...live(dialogPage.id),
              navigate: (id) => {
                setDialogPageId(null);
                openPage(id);
              },
            })
          }
        />
      )}
      {trended && (
        <TrendModal
          tag={trended}
          value={values[trended.id]}
          feed={feed}
          onClose={() => setTrendTag("")}
        />
      )}
      {question}
    </ScreenText.Provider>
  );
}

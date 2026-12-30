import type { AnyWidget } from "./widget.ts";

export type WidgetLoaders = Record<string, () => Promise<{ default: unknown }>>;

const widgets = new Map<string, AnyWidget>();
const problems: string[] = [];
let ready: Promise<void> = Promise.resolve();

const isWidget = (value: unknown): value is AnyWidget =>
  !!value && typeof value === "object" && "id" in value && "Face" in value && "fields" in value;

/** Loads every widget pack by itself, so one that throws cannot stop the others or the app. */
export function provideWidgets(loaders: WidgetLoaders): Promise<void> {
  ready = Promise.all(
    Object.entries(loaders).map(async ([path, load]) => {
      try {
        const found = (await load()).default;
        const list = Array.isArray(found) ? found : [found];
        for (const widget of list) {
          if (!isWidget(widget)) throw new Error("its default export is not defineWidget()");
          if (widgets.has(widget.id)) throw new Error(`"${widget.id}" is already provided`);
          widgets.set(widget.id, widget);
        }
      } catch (error) {
        const reason = error instanceof Error ? error.message : "it did not load";
        problems.push(`Widget pack ${path} was skipped: ${reason}`);
        console.error(problems.at(-1));
      }
    }),
  ).then(() => undefined);
  return ready;
}

/** Resolves once every widget pack has loaded or been skipped. */
export async function readyWidgets(): Promise<AnyWidget[]> {
  await ready;
  return [...widgets.values()].sort((a, b) => a.title.localeCompare(b.title));
}

export const findWidget = (id: string): AnyWidget | undefined => widgets.get(id);
export const widgetProblems = (): readonly string[] => problems;

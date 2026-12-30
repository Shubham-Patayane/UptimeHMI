import { render } from "@testing-library/react";
import { vi } from "vitest";
import { emptySource, type Mapping, type Source } from "@uptimehmi/model/opc.ts";
import {
  blankPage,
  type Kind,
  type Layout,
  type Page,
  type Widget,
} from "@uptimehmi/model/screens.ts";
import type { Value, Values } from "@uptimehmi/model/tags.ts";
import { createWidget } from "@uptimehmi/screens/layout/createWidget.ts";
import { Screens } from "@uptimehmi/screens/stage/Screens.tsx";

/** One reading of every simulator tag. */
export const values: Values = {
  level: 64.2,
  flow: 24,
  temperature: 45.5,
  pressure: 2.5,
  pump: true,
  target: 70,
  speed: 60,
  drain: false,
};

export const plcPump: Mapping = {
  id: "ua_pump",
  label: "PLC pump",
  node: "ns=1;s=Pump",
  unit: "",
  type: "boolean",
  min: 0,
  max: 1,
  writable: true,
};
export const plcSource: Source = { ...emptySource, tags: [plcPump] };

export const emptyPage = (id = "main"): Page => blankPage(id, `Page ${id}`);

/** A widget as the designer places it. */
export const make = (kind: Kind, patch: object = {}, source: Source = emptySource): Widget =>
  ({ ...createWidget(kind, source, emptyPage(), "base"), ...patch }) as Widget;

export const layoutOf = (...widgets: Widget[]): Layout => ({
  pages: [{ ...emptyPage(), widgets }],
  components: [],
  template: null,
});

type Options = Partial<Parameters<typeof Screens>[0]>;

/** Shows a layout as an operator sees it. `onWrite` records every value sent to the station. */
export function show(layout: Layout, options: Options = {}) {
  const onWrite = vi.fn<(id: string, value: Value) => Promise<void>>(() => Promise.resolve());
  const openPage = vi.fn();
  const props: Parameters<typeof Screens>[0] = {
    layout,
    source: emptySource,
    pageId: layout.pages[0].id,
    setPageId: vi.fn(),
    values,
    visible: true,
    startup: false,
    runtime: false,
    canWrite: true,
    onWrite,
    openPage,
    history: [],
    at: 1_700_000_000_000,
    online: true,
    status: { state: "online", message: "", lastRead: 1_700_000_000_000, faults: {} },
    ...options,
  };
  const view = render(<Screens {...props} />);
  return {
    ...view,
    onWrite: props.onWrite as typeof onWrite,
    openPage,
    update: (next: Options) => view.rerender(<Screens {...props} {...next} />),
  };
}

export const showWidget = (widget: Widget, options?: Options) => show(layoutOf(widget), options);

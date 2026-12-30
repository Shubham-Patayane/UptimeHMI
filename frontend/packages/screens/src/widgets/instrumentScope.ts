import type { Source } from "@uptimehmi/model/opc.ts";
import type { Alarm } from "@uptimehmi/model/records.ts";
import type { Page, Widget } from "@uptimehmi/model/screens.ts";
import type { Tag, Value, Values } from "@uptimehmi/model/tags.ts";
import type { TrendFeed } from "../layout/trend.ts";
import type { Ack } from "./extraWidgets.tsx";

export type Write = (id: string, value: Value) => Promise<void>;
export type Apply = (index: number) => Promise<void>;

/** Everything a widget on a screen may need to draw itself. */
export type InstrumentScope = {
  widget: Widget;
  tag?: Tag;
  source: Source;
  feed: TrendFeed;
  values: Values;
  catalog: Tag[];
  pages: Page[];
  current: string;
  alarms: Alarm[];
  value: Value | undefined;
  write?: Write;
  ack?: Ack;
  navigate?: (id: string) => void;
  popup?: (id: string) => void;
  presets: readonly string[];
  apply?: Apply;
};

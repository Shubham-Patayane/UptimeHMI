import type { ComponentType } from "react";
import type { Source } from "@uptimehmi/model/opc.ts";
import type { Component, Layout, Page, Param, Template, Widget } from "@uptimehmi/model/screens.ts";
import type { Tag } from "@uptimehmi/model/tags.ts";
import type { Arrange } from "@uptimehmi/screens/layout/arrange.ts";
import type { ScreenEnv } from "@uptimehmi/screens/stage/draw.tsx";
import type { AlarmRules } from "./AlarmsSection.tsx";
import type { DesignerScope } from "../DesignerToolbar.tsx";

/** Replaces the selected widget. `typing` joins the change to the last undo step. */
export type UpdateWidget = (next: Widget, typing?: boolean) => void;

/** What the properties panel shows and the edits it can make. */
export type InspectorScope = {
  // The selection.
  multi: boolean;
  chosen: Widget[];
  editable: Widget[];
  selected: Widget | undefined;
  Icon: ComponentType<{ size?: number }> | undefined;
  index: number;
  binding: Tag | undefined;
  definition: Component | undefined;
  pageButton: boolean;
  pick: (ids: string[], primary?: string | null) => void;
  // What the canvas edits: a page, a component or the template.
  editing: DesignerScope;
  component: Component | undefined;
  editedTemplate: Template | null;
  surface: Page;
  widgets: Widget[];
  openScope: (next: DesignerScope, id?: string) => void;
  // The project.
  current: Layout;
  pages: Page[];
  page: Page;
  pageIndex: number;
  pageLimit: boolean;
  reflowPage: boolean;
  components: Component[];
  template: Template | null;
  source: Source;
  /** The readings, history and alarms of the station at this moment. */
  live: ScreenEnv;
  alarmRules: AlarmRules;
  /** Tags a widget may use here: the published ones, and in a component its parameters. */
  catalog: Tag[];
  published: Tag[];
  params: Tag[];
  prefix: string;
  setPrefix: (next: string) => void;
  uploadError: string;
  // Edits of widgets.
  updateWidget: UpdateWidget;
  uploadImage: (file: File | undefined, widget: Extract<Widget, { kind: "image" }>) => void;
  duplicate: () => void;
  removeWidget: () => void;
  setLayerOf: (items: Widget[], id: string) => void;
  arrange: (op: Arrange) => void;
  makeFromSelection: () => void;
  // Edits of pages, components and the template.
  change: (
    next: Layout,
    nextPage?: string,
    nextSelection?: string | null,
    typing?: boolean,
  ) => void;
  updatePage: (
    patch: Partial<Page>,
    id?: string | null,
    typing?: boolean,
    ids?: readonly string[],
  ) => void;
  resizeScreen: (width: number, height: number) => void;
  addPage: (copy: boolean) => void;
  removePage: () => void;
  movePage: (gap: number) => void;
  updateParams: (next: Param[], typing?: boolean) => void;
  addParam: () => void;
  deleteComponent: () => void;
  createTemplate: () => void;
  removeTemplate: () => void;
};

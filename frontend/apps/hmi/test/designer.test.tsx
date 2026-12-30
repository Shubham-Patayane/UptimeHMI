import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { emptySource } from "@uptimehmi/model/opc.ts";
import { blankPage, type Layout } from "@uptimehmi/model/screens.ts";
import { listWidgetGroups } from "@uptimehmi/screens/widgets/registry.ts";
import { themeColor } from "@uptimehmi/screens/layout/themeColor.ts";
import type { ScreenEnv } from "@uptimehmi/screens/stage/draw.tsx";
import { mockApi } from "../../../testing/api.ts";
import { AddWidgetModal } from "../src/features/designer/AddWidgetModal.tsx";
import { ContextMenu } from "../src/components/ContextMenu.tsx";
import { Designer } from "../src/features/designer/Designer.tsx";

beforeEach(() => {
  mockApi({ "custom-widgets": [] });
});

const widgets = () => within(screen.getByRole("group", { name: "Widgets" })).getAllByRole("button");

describe("add widget window", () => {
  const show = async () => {
    const onPick = vi.fn();
    const onClose = vi.fn();
    render(<AddWidgetModal onPick={onPick} onClose={onClose} />);
    await act(async () => {});
    return { onPick, onClose };
  };
  const all = listWidgetGroups().flatMap((g) => g.items);

  test("lists every widget once, each with a description", async () => {
    await show();
    const cards = widgets();
    expect(cards).toHaveLength(all.length);
    for (const card of cards) expect(card.querySelector("small")?.textContent).toBeTruthy();
  });

  test("search finds a widget by name or description", async () => {
    const { onPick, onClose } = await show();
    await userEvent.type(screen.getByRole("searchbox"), "keep");
    expect(screen.getByText("No widgets match “keep”.")).toBeTruthy();
    await userEvent.clear(screen.getByRole("searchbox"));
    await userEvent.type(screen.getByRole("searchbox"), "back-flow");
    await userEvent.click(widgets()[0]);
    expect(onPick).toHaveBeenCalledExactlyOnceWith("checkvalve");
    expect(onClose).toHaveBeenCalledOnce();
  });

  test("a group shows only its own widgets", async () => {
    await show();
    await userEvent.click(screen.getByRole("button", { name: /^Charts/ }));
    const charts = listWidgetGroups().find((g) => g.group === "Charts")!.items;
    expect(widgets()).toHaveLength(charts.length);
  });

  test("Escape closes it", async () => {
    const { onClose } = await show();
    await userEvent.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledOnce();
  });
});

test("the right-click menu works from the keyboard and skips what is off", async () => {
  const run = vi.fn();
  const onClose = vi.fn();
  const icon = () => null;
  render(
    <ContextMenu
      x={0}
      y={0}
      onClose={onClose}
      items={[
        { label: "Copy", icon: icon as never, run: vi.fn() },
        { label: "Paste", icon: icon as never, run: vi.fn(), disabled: true },
        "divider",
        { label: "Delete", icon: icon as never, run },
      ]}
    />,
  );
  expect(document.activeElement?.textContent).toBe("Copy");
  await userEvent.keyboard("{ArrowDown}");
  expect(document.activeElement?.textContent).toBe("Delete");
  await userEvent.keyboard("{Enter}");
  expect(run).toHaveBeenCalledOnce();
  expect(onClose).toHaveBeenCalledOnce();
});

describe("designer", () => {
  const layout: Layout = { pages: [blankPage("main", "Main")], components: [], template: null };
  const live: ScreenEnv = {
    layout,
    source: emptySource,
    values: { level: 50 },
    history: [],
    at: 1_700_000_000_000,
    online: true,
    status: { state: "online", message: "", lastRead: null, faults: {} },
    plcLock: "",
    recipes: [],
    alarms: [],
  };
  const show = async (patch: Partial<Parameters<typeof Designer>[0]> = {}) => {
    const onSave = vi.fn<(layout: Layout) => Promise<void>>(() => Promise.resolve());
    const onDraft = vi.fn<(layout: Layout | null) => void>();
    const props = {
      layout,
      live,
      alarmRules: { list: [], save: vi.fn(() => Promise.resolve()) },
      pageId: "main",
      setPageId: vi.fn(),
      visible: true,
      online: true,
      onSave,
      onDraft,
      render: (widget: { label: string }) => <span>{widget.label}</span>,
      ...patch,
    };
    const view = render(<Designer {...props} />);
    await act(async () => {});
    const accept = screen.queryByRole("button", { name: "Start editing" });
    if (accept) await userEvent.click(accept);
    return {
      onSave,
      onDraft,
      update: (next: object) => view.rerender(<Designer {...props} {...next} />),
    };
  };
  const button = (name: string | RegExp) => screen.getByRole<HTMLButtonElement>("button", { name });
  const add = async (name: string) => {
    await userEvent.click(button(/Add widget/));
    await userEvent.click(widgets().find((c) => c.querySelector("strong")!.textContent === name)!);
  };
  const kinds = (onSave: { mock: { calls: [Layout][] } }) =>
    onSave.mock.calls.at(-1)![0].pages[0].widgets.map((w) => w.kind);

  test("moves to its own window only without unsaved edits", async () => {
    const opened = vi.spyOn(window, "open").mockReturnValue(null);
    await show();
    expect(screen.getByLabelText("Canvas status").textContent).toContain("No issues");
    await userEvent.click(button("Open in its own window"));
    expect(opened.mock.calls[0][0]).toBe("#designer-window:main");
    // The browser refused it, so the designer stays and says so.
    expect(screen.getByText(/No new window opened/)).toBeTruthy();
    await add("Gauge");
    expect(button("Open in its own window").disabled).toBe(true);
    opened.mockRestore();
  });

  test("adds a widget and publishes it", async () => {
    const { onSave } = await show();
    expect(button("Save").disabled).toBe(true);
    await add("Gauge");
    await userEvent.click(button("Save"));
    expect(kinds(onSave)).toEqual(["gauge"]);
  });

  test("an image file is stored in the widget, and a wrong file is refused", async () => {
    const { onSave } = await show();
    await add("Image");
    const field = screen.getByLabelText(/Upload file/);
    await userEvent.setup({ applyAccept: false }).upload(field, new File(["x"], "a.txt"));
    expect(screen.getByText(/Use a PNG, JPEG, SVG or WebP image/)).toBeTruthy();
    await userEvent.upload(field, new File(["x"], "a.png", { type: "image/png" }));
    expect(await screen.findByText(/Embedded image/)).toBeTruthy();
    await userEvent.click(button("Save"));
    expect(onSave.mock.calls[0][0].pages[0].widgets[0]).toMatchObject({
      src: expect.stringMatching(/^data:image\/png/),
    });
  });

  test("reports the unsaved layout, so new widgets get live values", async () => {
    const { onDraft } = await show();
    await add("Gauge");
    await waitFor(() => expect(onDraft.mock.lastCall![0]?.pages[0].widgets).toHaveLength(1));
  });

  test("undo and redo step through the changes", async () => {
    const { onSave } = await show();
    await add("Gauge");
    await add("Tank");
    await add("Valve");
    await userEvent.click(button(/^Undo/));
    await userEvent.click(button(/^Undo/));
    await userEvent.click(button(/^Redo/));
    await userEvent.click(button("Save"));
    expect(kinds(onSave)).toEqual(["gauge", "tank"]);
  });

  test("keeps the work when the station refuses it", async () => {
    const onSave = vi.fn(() => Promise.reject(new Error("Someone else published")));
    await show({ onSave });
    await add("Gauge");
    await userEvent.click(button("Save"));
    expect(button("Save").disabled).toBe(false);
    expect(document.body.textContent).toContain("Someone else published");
  });

  test("changing the page, its fonts or its theme stays on the page tab", async () => {
    await show();
    await add("Gauge");
    const pageTab = () => button("Page").getAttribute("aria-pressed");
    expect(pageTab()).toBe("false");
    await userEvent.click(button("Page"));
    const choose = async (field: HTMLSelectElement) => {
      const other = [...field.options].find((o) => o.value !== field.value && !o.disabled)!;
      await userEvent.selectOptions(field, other.value);
      expect(pageTab(), field.closest("label")?.textContent ?? "").toBe("true");
    };
    const properties = () => within(screen.getByRole("complementary", { name: "Properties" }));
    const fields = () => [
      ...screen
        .getByRole("complementary", { name: "Properties" })
        .querySelectorAll<HTMLSelectElement>("select"),
    ];
    expect(fields().length).toBeGreaterThanOrEqual(5);
    for (let i = 0; i < fields().length; i++) await choose(fields()[i]);
    await userEvent.click(button(/^Undo/));
    expect(pageTab()).toBe("true");
    await userEvent.click(properties().getByRole("button", { name: /template/i }));
    expect(button("Widget").getAttribute("aria-pressed")).toBe("false");
  });

  test("warns when another panel published a different layout", async () => {
    const { update } = await show();
    await add("Gauge");
    update({ layout: { ...layout, pages: [blankPage("main", "Renamed elsewhere")] } });
    expect(document.body.textContent).toMatch(/another panel|changed|newer/i);
  });
});

test("short theme colours are made long, as the colour picker needs", () => {
  const root = document.documentElement.style;
  root.setProperty("--test", "#fa0");
  expect(themeColor("--test")).toBe("#ffaa00");
  root.setProperty("--test", "#102030");
  expect(themeColor("--test")).toBe("#102030");
  root.setProperty("--test", "red");
  expect(themeColor("--test")).toBe("#808080");
  root.removeProperty("--test");
});

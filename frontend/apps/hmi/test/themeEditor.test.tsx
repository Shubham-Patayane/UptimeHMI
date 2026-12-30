import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { appThemeColors, parseTheme, type AppTheme } from "@uptimehmi/model/themes.ts";
import template from "../../../themes/_template.json";
import { Themes } from "../src/features/themes/Themes.tsx";
import {
  installProjectThemes,
  projectThemeKey,
  rememberedThemes,
  rememberThemes,
} from "../src/themes.ts";

const night: AppTheme = { id: "night", ...parseTheme(template), name: "Night" };

function show(themes: AppTheme[] = [night]) {
  const save = vi.fn<(themes: AppTheme[]) => Promise<void>>(() => Promise.resolve());
  const pick = vi.fn();
  render(<Themes themes={themes} editable save={save} pick={pick} />);
  return { save, pick };
}
const press = (name: string | RegExp) => userEvent.click(screen.getByRole("button", { name }));
const code = (name: string) => screen.getByLabelText<HTMLInputElement>(`${name} colour code`);
const retype = async (field: HTMLInputElement, text: string) => {
  await userEvent.clear(field);
  await userEvent.type(field, text);
};

beforeEach(() => {
  installProjectThemes([night]);
  document.documentElement.dataset.theme = projectThemeKey("night");
});

describe("theme editor", () => {
  test("saves an edited colour and shows the theme", async () => {
    const { save, pick } = show();
    await press("Edit");
    await retype(code("Accent"), "#00ffcc");
    await press("Save theme");
    expect(save.mock.calls[0][0][0]).toEqual({
      ...night,
      colors: { ...night.colors, accent: "#00ffcc" },
    });
    expect(pick).toHaveBeenCalledExactlyOnceWith("project:night");
  });

  test("a new theme starts from the colours on screen", async () => {
    show([]);
    await press("New theme");
    expect(code("Accent").value).toBe(night.colors.accent);
  });

  test("a copy gets its own id", async () => {
    const { save } = show();
    await press("Duplicate Night");
    await press("Save theme");
    expect(save.mock.calls[0][0].map((t) => t.id)).toEqual(["night", "night-copy"]);
  });

  test("two themes cannot share a name", async () => {
    const { save } = show();
    await press("Duplicate Night");
    await retype(screen.getByLabelText("Theme name"), "NIGHT");
    await press("Save theme");
    expect(screen.getByRole("alert").textContent).toBe("Another theme has this name.");
    expect(save).not.toHaveBeenCalled();
  });

  test("warns about text that is hard to read", async () => {
    show();
    await press("Edit");
    expect(screen.queryByText("Hard to read")).toBeNull();
    await retype(code("Text"), night.colors.panel);
    expect(screen.getByText("Hard to read")).toBeTruthy();
    expect(screen.getByText(/^Text on Cards/)).toBeTruthy();
  });

  test("a half-typed colour cannot be saved", async () => {
    const { save } = show();
    await press("Edit");
    await retype(code("Accent"), "#12");
    await press("Save theme");
    expect(save).not.toHaveBeenCalled();
  });

  test("a file that is not a theme is refused", async () => {
    show();
    await userEvent.upload(
      screen.getByLabelText("Import theme"),
      new File(["nope"], "x.json", { type: "application/json" }),
    );
    expect((await screen.findByRole("alert")).textContent).toMatch(/not valid JSON/);
  });

  test("every colour can be edited", async () => {
    show();
    await press("Edit");
    expect(screen.getAllByLabelText(/colour code$/)).toHaveLength(appThemeColors.length);
  });
});

test("a panel remembers the project's themes, and ignores damaged ones", () => {
  rememberThemes("line-1", [night]);
  expect(rememberedThemes("line-1")).toEqual([night]);
  expect(rememberedThemes("line-2")).toEqual([]);
  localStorage.setItem("uptimehmi-themes:line-1", "{broken");
  expect(rememberedThemes("line-1")).toEqual([]);
});

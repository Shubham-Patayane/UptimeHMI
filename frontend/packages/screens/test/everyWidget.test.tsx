import { act, fireEvent, screen } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { defaultStyle, variants, type Kind, type Variant } from "@uptimehmi/model/screens.ts";
import { cardOf, widgetCards } from "@uptimehmi/model/widgetCards.ts";
import { variantKinds, variantsFor } from "@uptimehmi/screens/layout/variants.ts";
import { mockApi } from "../../../testing/api.ts";
import { layoutOf, make, plcPump, plcSource, show, showWidget, values } from "./draw.tsx";

const kinds = widgetCards.map((card) => card.kind as Kind).filter((kind) => kind !== "component");
/** Every widget type in every look it offers. */
const looks = kinds.flatMap((kind) =>
  (variantKinds.includes(kind) ? variantsFor(kind, variants) : (["card"] as const)).map(
    (variant) => [kind, variant] as const,
  ),
);
const styled = (kind: Kind, variant: Variant, patch: object = {}) =>
  make(kind, { style: { ...defaultStyle, variant }, ...patch });

/** Presses every button and changes every field that is not disabled. */
async function useEverything(root: HTMLElement) {
  await act(async () => {
    for (const button of root.querySelectorAll("button")) {
      fireEvent.pointerDown(button, { button: 0, pointerId: 1 });
      fireEvent.pointerUp(button, { pointerId: 1 });
      fireEvent.click(button);
      fireEvent.keyDown(button, { key: "Enter" });
      fireEvent.keyUp(button, { key: "Enter" });
    }
    for (const field of root.querySelectorAll<HTMLInputElement>("input, select")) {
      if (field.disabled) continue;
      fireEvent.change(field, { target: { value: field.tagName === "SELECT" ? "1" : "50" } });
      fireEvent.pointerUp(field);
      fireEvent.blur(field);
    }
    for (const form of root.querySelectorAll("form")) fireEvent.submit(form);
  });
}

beforeEach(() => {
  mockApi({ "custom-widgets": [] });
  vi.spyOn(window, "confirm").mockReturnValue(true);
});

describe.each(looks)("%s as %s", (kind, variant) => {
  test("shows a live value", async () => {
    const { container } = showWidget(styled(kind, variant));
    await act(async () => {});
    expect(container.querySelector("[role=alert]")).toBeNull();
    expect(container.textContent).not.toMatch(/Binding unavailable|failed/);
    expect(container.textContent).not.toMatch(/NaN|undefined|\[object/);
  });

  test("survives a missing signal and a deleted tag", async () => {
    const view = showWidget(styled(kind, variant), { values: {} });
    await act(async () => {});
    expect(view.container.textContent).not.toMatch(/failed|NaN|undefined/);
    const bind = cardOf(kind)?.bind;
    if (!bind || bind === "none" || bind === "optional") return;
    view.update({ layout: layoutOf(styled(kind, variant, { tag: "deleted" })) });
    expect(view.container.textContent).not.toMatch(/failed|NaN|undefined/);
  });

  test("never writes for an account that may not", async () => {
    const onApply = vi.fn(() => Promise.resolve());
    const { container, onWrite } = showWidget(styled(kind, variant), {
      canWrite: false,
      role: "viewer",
      presets: ["Morning"],
      onApply,
    });
    await useEverything(container);
    expect(onWrite).not.toHaveBeenCalled();
    expect(onApply).not.toHaveBeenCalled();
  });
});

const controls: Kind[] = ["toggle", "button", "dropdown", "segmented", "textinput", "stepper"];

test.each(controls)("%s cannot reach the PLC while another PC holds it", async (kind) => {
  const widget = {
    ...make(kind),
    tag: kind === "textinput" || kind === "stepper" ? "ua_speed" : "ua_pump",
  };
  const speed = { ...plcPump, id: "ua_speed", type: "number" as const, max: 100 };
  const { container, onWrite } = showWidget(widget, {
    source: { ...plcSource, tags: [plcPump, speed] },
    values: { ...values, ua_pump: true, ua_speed: 40 },
    plcLock: "Line PC runs the sequence",
  });
  await useEverything(container);
  expect(onWrite).not.toHaveBeenCalled();
  expect(screen.getByTitle("Line PC runs the sequence")).toBeTruthy();
});

// The proof that `useEverything` really operates the controls, so "never writes" above means something.
test.each<Kind>([...controls, "setpoint", "slider"])("%s writes when allowed", async (kind) => {
  const { container, onWrite } = showWidget(make(kind));
  await useEverything(container);
  expect(onWrite).toHaveBeenCalled();
});

test("a widget that breaks says so and leaves the others running", () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const broken = make("diagram", { id: "broken", label: "Broken", items: undefined });
  show(layoutOf(broken, make("reading", { tag: "level", label: "Level" })));
  expect(screen.getByRole("alert").textContent).toMatch(/^Broken failed/);
  expect(screen.getByText("64.2")).toBeTruthy();
});

import { act, fireEvent, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, test, vi } from "vitest";
import { defaultStyle, type Variant } from "@uptimehmi/model/screens.ts";
import { make, plcSource, showWidget, values } from "./draw.tsx";

const look = (variant: Variant) => ({ style: { ...defaultStyle, variant } });
const refuse = () => vi.fn(() => Promise.reject(new Error("Refused")));

describe("toggle", () => {
  test.each<Variant>(["card", "compact", "bare"])(
    "%s writes the opposite value",
    async (variant) => {
      const { onWrite } = showWidget(
        make("toggle", { tag: "pump", label: "Pump", ...look(variant) }),
      );
      const button = screen.getByRole("switch", { name: "Pump" });
      expect(button.getAttribute("aria-checked")).toBe("true");
      await userEvent.click(button);
      expect(onWrite).toHaveBeenCalledExactlyOnceWith("pump", false);
    },
  );

  test("shows the station's value, not the press", async () => {
    const view = showWidget(make("toggle", { tag: "pump", label: "Pump", ...look("card") }));
    await userEvent.click(screen.getByRole("switch"));
    expect(screen.getByRole("switch").getAttribute("aria-checked")).toBe("true");
    view.update({ values: { ...values, pump: false } });
    expect(screen.getByRole("switch").getAttribute("aria-checked")).toBe("false");
  });

  test("ignores a second press until the first is answered", async () => {
    let answer = () => {};
    const onWrite = vi.fn(() => new Promise<void>((done) => (answer = done)));
    showWidget(make("toggle", { tag: "pump", ...look("card") }), { onWrite });
    const button = screen.getByRole<HTMLButtonElement>("switch");
    await userEvent.click(button);
    expect(button.disabled).toBe(true);
    await userEvent.click(button);
    expect(onWrite).toHaveBeenCalledTimes(1);
    await act(async () => answer());
    expect(button.disabled).toBe(false);
  });
});

describe("setpoint", () => {
  const card = make("setpoint", { tag: "target", label: "Target", ...look("card") });
  const field = () => screen.getByRole<HTMLInputElement>("spinbutton");

  test("sends the typed value and clears the field", async () => {
    const { onWrite } = showWidget(card);
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Apply" }).disabled).toBe(true);
    await userEvent.type(field(), "42.5{Enter}");
    expect(onWrite).toHaveBeenCalledExactlyOnceWith("target", 42.5);
    expect(field().value).toBe("");
  });

  test("keeps the typed value when the station refuses it", async () => {
    showWidget(card, { onWrite: refuse() });
    await userEvent.type(field(), "42{Enter}");
    expect(field().value).toBe("42");
    expect(field().disabled).toBe(false);
  });

  test.each(["5", "96"])("refuses %s, outside the tag's range", async (typed) => {
    const { onWrite } = showWidget(card);
    await userEvent.type(field(), typed);
    await userEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(onWrite).not.toHaveBeenCalled();
  });

  test("writes from the touch keypad", async () => {
    const { onWrite } = showWidget(card);
    await userEvent.click(screen.getByRole("button", { name: "Open keypad for Target" }));
    const pad = within(screen.getByRole("dialog", { name: "Target" }));
    for (const key of ["5", "5"]) await userEvent.click(pad.getByRole("button", { name: key }));
    await userEvent.click(pad.getByRole("button", { name: "Apply" }));
    expect(onWrite).toHaveBeenCalledExactlyOnceWith("target", 55);
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("touch keypad", () => {
  async function open() {
    const view = showWidget(make("setpoint", { tag: "target", label: "Target", ...look("card") }));
    await userEvent.click(screen.getByRole("button", { name: /Open keypad/ }));
    return { ...view, pad: within(screen.getByRole("dialog")) };
  }
  const apply = (pad: Awaited<ReturnType<typeof open>>["pad"]) =>
    pad.getByRole<HTMLButtonElement>("button", { name: "Apply" });

  test("shows the current value and range", async () => {
    const { pad } = await open();
    expect(pad.getByText("Current: 70 %")).toBeTruthy();
    expect(pad.getByText(/Range: 10 – 95/)).toBeTruthy();
  });

  test("explains why a value is refused", async () => {
    const { pad } = await open();
    expect(apply(pad).disabled).toBe(true);
    await userEvent.keyboard("99");
    expect(pad.getByRole("alert").textContent).toBe("Above maximum (95)");
    expect(apply(pad).disabled).toBe(true);
    await userEvent.keyboard("{Backspace}");
    expect(pad.getByRole("alert").textContent).toBe("Below minimum (10)");
  });

  test("takes a keyboard, with Enter to apply", async () => {
    const { onWrite } = await open();
    await userEvent.keyboard("61,5{Enter}");
    expect(onWrite).toHaveBeenCalledExactlyOnceWith("target", 61.5);
  });

  test("Clear, sign and decimal keys edit the entry", async () => {
    const { pad } = await open();
    const shown = () => screen.getByRole("dialog").querySelector("output")!.textContent;
    for (const name of ["8", "Decimal point", "2", "Toggle sign"])
      await userEvent.click(pad.getByRole("button", { name }));
    expect(shown()).toContain("-8.2");
    await userEvent.click(pad.getByRole("button", { name: "Clear" }));
    expect(shown()).toContain("70");
  });

  test("Escape and a press outside close it without writing", async () => {
    const { onWrite } = await open();
    await userEvent.keyboard("50{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: /Open keypad/ }));
    fireEvent.pointerDown(document.querySelector(".sb-numpad-backdrop")!);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(onWrite).not.toHaveBeenCalled();
  });
});

describe("slider", () => {
  const widget = make("slider", { tag: "speed", label: "Speed", ...look("card") });

  test("writes once on release, not while dragging", async () => {
    const { onWrite } = showWidget(widget);
    const thumb = screen.getByRole("slider");
    for (const value of ["62", "70", "80"]) fireEvent.change(thumb, { target: { value } });
    expect(onWrite).not.toHaveBeenCalled();
    await act(async () => fireEvent.pointerUp(thumb));
    expect(onWrite).toHaveBeenCalledTimes(1);
    expect(onWrite.mock.calls[0][0]).toBe("speed");
    expect(onWrite.mock.calls[0][1]).toBeCloseTo(80, 0);
  });

  test("is locked while the signal is missing", () => {
    showWidget(widget, { values: {} });
    expect(screen.getByRole<HTMLInputElement>("slider").disabled).toBe(true);
    expect(screen.getByText("—")).toBeTruthy();
  });
});

describe("choices", () => {
  const options = [
    { value: 20, label: "Slow" },
    { value: 60, label: "Normal" },
    { value: 100, label: "Fast" },
  ];

  test("a dropdown shows and writes the named value", async () => {
    const { onWrite } = showWidget(make("dropdown", { tag: "speed", label: "Speed", options }));
    const list = screen.getByRole<HTMLSelectElement>("combobox", { name: "Speed" });
    expect(list.selectedOptions[0].text).toBe("Normal");
    await userEvent.selectOptions(list, "Fast");
    expect(onWrite).toHaveBeenCalledExactlyOnceWith("speed", 100);
  });

  test("a dropdown shows a value that has no name", () => {
    showWidget(make("dropdown", { tag: "speed", options }), { values: { ...values, speed: 33 } });
    expect(screen.getByRole<HTMLSelectElement>("combobox").selectedOptions[0].text).toBe("33 %");
  });

  test("a segmented control skips the value already set", async () => {
    const { onWrite } = showWidget(make("segmented", { tag: "speed", options }));
    expect(screen.getByRole("radio", { name: "Normal" }).getAttribute("aria-checked")).toBe("true");
    await userEvent.click(screen.getByRole("radio", { name: "Normal" }));
    expect(onWrite).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("radio", { name: "Slow" }));
    expect(onWrite).toHaveBeenCalledExactlyOnceWith("speed", 20);
  });

  test("an on/off tag is written as true or false, never as a number", async () => {
    const onOff = [
      { value: 0, label: "Shut" },
      { value: 1, label: "Open" },
    ];
    const { onWrite } = showWidget(make("segmented", { tag: "drain", options: onOff }));
    await userEvent.click(screen.getByRole("radio", { name: "Open" }));
    expect(onWrite).toHaveBeenCalledExactlyOnceWith("drain", true);
  });
});

describe("stepper", () => {
  const widget = (step: number) => make("stepper", { tag: "speed", label: "Speed", step });
  const press = (name: RegExp) => userEvent.click(screen.getByRole("button", { name }));

  test("steps up and down without float noise", async () => {
    const { onWrite } = showWidget(widget(0.1), { values: { ...values, speed: 60.2 } });
    await press(/Increase/);
    await press(/Decrease/);
    expect(onWrite.mock.calls).toEqual([
      ["speed", 60.3],
      ["speed", 60.1],
    ]);
  });

  test("stops at the ends of the range", async () => {
    const view = showWidget(widget(10), { values: { ...values, speed: 95 } });
    await press(/Increase/);
    expect(view.onWrite).toHaveBeenLastCalledWith("speed", 100);
    view.update({ values: { ...values, speed: 100 } });
    expect(screen.getByRole<HTMLButtonElement>("button", { name: /Increase/ }).disabled).toBe(true);
  });
});

describe("number input", () => {
  const field = () => screen.getByRole<HTMLInputElement>("spinbutton");

  test("applies on Enter and follows the live value again", async () => {
    const view = showWidget(make("textinput", { tag: "speed", label: "Speed" }));
    expect(field().value).toBe("60");
    await userEvent.clear(field());
    await userEvent.type(field(), "75{Enter}");
    expect(view.onWrite).toHaveBeenCalledExactlyOnceWith("speed", 75);
    view.update({ values: { ...values, speed: 76 } });
    expect(field().value).toBe("76");
  });

  test("a live change does not overwrite what is being typed", async () => {
    const view = showWidget(make("textinput", { tag: "speed" }));
    await userEvent.type(field(), "5");
    const typed = field().value;
    view.update({ values: { ...values, speed: 20 } });
    expect(field().value).toBe(typed);
    await userEvent.keyboard("{Escape}");
    expect(field().value).toBe("20");
  });
});

describe("buttons", () => {
  const button = (action: string, patch: object = {}) =>
    make("button", { tag: "drain", label: "Drain", action, ...patch });

  test("toggle and fixed-value buttons write once per press", async () => {
    const view = showWidget(button("toggle"));
    await userEvent.click(screen.getByRole("button", { name: "Drain" }));
    expect(view.onWrite).toHaveBeenLastCalledWith("drain", true);
    view.unmount();
    const next = showWidget(button("write", { tag: "speed", writeValue: 45 }));
    await userEvent.click(screen.getByRole("button", { name: "Drain" }));
    expect(next.onWrite).toHaveBeenCalledExactlyOnceWith("speed", 45);
  });

  test("a hold button is on only while held", async () => {
    const { onWrite } = showWidget(button("momentary"));
    const hold = screen.getByRole("button", { name: "Drain" });
    fireEvent.pointerDown(hold, { button: 0, pointerId: 1 });
    expect(onWrite.mock.calls).toEqual([["drain", true]]);
    fireEvent.pointerUp(hold, { pointerId: 1 });
    expect(onWrite.mock.calls).toEqual([
      ["drain", true],
      ["drain", false],
    ]);
  });

  test.each([
    ["the pointer is cancelled", (hold: HTMLElement) => fireEvent.pointerCancel(hold)],
    ["capture is lost", (hold: HTMLElement) => fireEvent.lostPointerCapture(hold)],
    ["focus moves away", (hold: HTMLElement) => fireEvent.blur(hold)],
  ])("a held button lets go when %s", (_, leave) => {
    const { onWrite } = showWidget(button("momentary"));
    const hold = screen.getByRole("button", { name: "Drain" });
    fireEvent.pointerDown(hold, { button: 0, pointerId: 1 });
    leave(hold);
    expect(onWrite).toHaveBeenLastCalledWith("drain", false);
  });

  test("a held button lets go when the page changes under it", () => {
    const { onWrite, unmount } = showWidget(button("momentary"));
    fireEvent.pointerDown(screen.getByRole("button", { name: "Drain" }), {
      button: 0,
      pointerId: 1,
    });
    unmount();
    expect(onWrite).toHaveBeenLastCalledWith("drain", false);
  });
});

describe("preset picker", () => {
  const presets = ["Morning", "Night"];

  test("asks before loading the picked preset", async () => {
    const onApply = vi.fn(() => Promise.resolve());
    const ask = vi.spyOn(window, "confirm").mockReturnValue(false);
    showWidget(make("recipe", { confirm: true }), { presets, onApply });
    await userEvent.selectOptions(screen.getByRole("combobox"), "Night");
    await userEvent.click(screen.getByRole("button", { name: "Load" }));
    expect(ask).toHaveBeenCalledWith("Load the preset “Night”?");
    expect(onApply).not.toHaveBeenCalled();
    ask.mockReturnValue(true);
    await userEvent.click(screen.getByRole("button", { name: "Load" }));
    expect(onApply).toHaveBeenCalledExactlyOnceWith(1);
  });

  test("has nothing to load in a project without presets", () => {
    showWidget(make("recipe"), { onApply: vi.fn() });
    expect(screen.getByText("No presets")).toBeTruthy();
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Load" }).disabled).toBe(true);
  });
});

test("a control bound to a PLC tag is marked as one", () => {
  const { container } = showWidget(make("toggle", { tag: "ua_pump", ...look("card") }), {
    source: plcSource,
    values: { ua_pump: true },
  });
  expect(container.textContent).toContain("PLC");
});

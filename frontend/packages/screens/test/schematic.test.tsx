import { describe, expect, test } from "vitest";
import { schematicKinds } from "@uptimehmi/screens/widgets/drawn/schematicArt.tsx";
import { listWidgetGroups } from "@uptimehmi/screens/widgets/registry.ts";
import { pipeArrows } from "@uptimehmi/screens/layout/pipeArrows.ts";
import { pageScale } from "@uptimehmi/screens/stage/Canvas.tsx";
import { blankPage, parseLayout } from "@uptimehmi/model/screens.ts";
import { emptySource } from "@uptimehmi/model/opc.ts";
import { layoutOf, make, plcPump, showWidget, values } from "./draw.tsx";

test("the palette lists every schematic drawing in its own group", () => {
  const group = listWidgetGroups().find((entry) => entry.group === "Schematic");
  expect(group?.items.map((item) => item.kind)).toEqual([...schematicKinds]);
});

describe("schematic equipment", () => {
  const face = (root: HTMLElement) => root.querySelector<HTMLElement>(".sb-line")!;

  test("says in words whether it runs, not only by colour", () => {
    const view = showWidget(make("inlinepump", { tag: "pump" }));
    expect(face(view.container).dataset.on).toBe("true");
    expect(face(view.container).textContent).toBe("Running");
    view.update({ values: { ...values, pump: false } });
    expect(face(view.container).dataset.on).toBe("false");
    expect(face(view.container).textContent).toBe("Stopped");
    view.update({ values: {} });
    expect(face(view.container).dataset.signal).toBe("false");
    expect(face(view.container).textContent).toBe("No signal");
  });

  test("a tank fills to its level and shows layers for a temperature", () => {
    const tank = showWidget(make("buffertank", { tag: "level" }));
    expect(face(tank.container).textContent).toContain("64.2");
    expect(
      Number(tank.container.querySelector(".sb-line .sb-line-fill")!.getAttribute("height")),
    ).toBeCloseTo(128 * 0.642);
    const warm = { ...plcPump, id: "ua_t", type: "number" as const, unit: "°C", max: 100 };
    const layers = showWidget(make("buffertank", { tag: "ua_t" }), {
      source: { ...emptySource, tags: [warm] },
      values: { ua_t: 49.7 },
    });
    expect(layers.container.querySelector("linearGradient")).toBeTruthy();
    expect(layers.container.querySelector(".sb-line .sb-line-fill")).toBeNull();
  });
});

describe("pipe direction arrows", () => {
  test("point along each long run and turn around with the flow", () => {
    const run: [number, number][] = [
      [0, 10],
      [100, 10],
      [100, 20],
    ];
    expect(pipeArrows(run, 6, false)).toBe("M59.4 10.0L43.4 19.4L43.4 0.6Z");
    expect(pipeArrows(run, 6, true)).toBe("M40.6 10.0L56.6 0.6L56.6 19.4Z");
  });

  test("are saved only when on", () => {
    const pipe = (patch: object) =>
      parseLayout(layoutOf(make("pipe", patch))).pages[0].widgets[0] as { arrows?: boolean };
    expect(pipe({ arrows: true }).arrows).toBe(true);
    expect("arrows" in pipe({ arrows: false })).toBe(false);
    expect("arrows" in pipe({})).toBe(false);
    expect(() => pipe({ arrows: "yes" })).toThrow("Pipe arrows must be true or false");
  });
});

describe("page scaling", () => {
  const page = { width: 1280, height: 800 };

  test("new pages show whole on the screen", () => {
    expect(blankPage("a", "A").scaling).toBe("reflow");
    expect(pageScale("fit", page, { width: 1888, height: 1000 })).toBeCloseTo(1.25);
  });

  test("a reflow page fits the screen too, unless it was drawn much taller", () => {
    expect(pageScale("reflow", page, { width: 1888, height: 1000 })).toBeCloseTo(1.25);
    expect(pageScale("reflow", { width: 1280, height: 3000 }, { width: 1280, height: 800 })).toBe(
      1,
    );
  });

  test("fit width still ignores the height", () => {
    expect(pageScale("fit-width", page, { width: 1920, height: 500 })).toBe(1.5);
  });
});

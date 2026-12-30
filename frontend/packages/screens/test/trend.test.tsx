import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { emptySource } from "@uptimehmi/model/opc.ts";
import { expect, test } from "vitest";
import { Trend } from "../src/trends/Trend.tsx";
import { values } from "./draw.tsx";

const source = {
  ...emptySource,
  tags: [
    {
      id: "ua_flow",
      label: "Loop flow",
      type: "number" as const,
      unit: "L/min",
      min: 0,
      max: 100,
      writable: false,
      node: "ns=2;s=Flow",
    },
  ],
};
const sample = (at: number) => ({ at, values: { ...values, level: 40, ua_flow: 24 } });
const show = () => render(<Trend history={[sample(1000), sample(2000)]} source={source} />);
const list = () => within(screen.getByRole("group", { name: "Plot tags" }));
const lines = () => document.querySelectorAll(".pen-plot path").length;

test("lists the tags under their source, with their last value", () => {
  show();
  expect(list().getByRole("heading", { name: "Simulator" })).toBeTruthy();
  expect(list().getByRole("button", { name: /Loop flow.*24.*L\/min/ })).toBeTruthy();
});

test("plots, hides and removes a tag from its row", async () => {
  show();
  expect(lines()).toBe(1);
  await userEvent.click(list().getByRole("button", { name: /^Loop flow/ }));
  expect(lines()).toBe(2);
  expect(screen.getByText("2 of 8 plotted")).toBeTruthy();
  await userEvent.click(list().getByRole("button", { name: "Hide Loop flow" }));
  expect(lines()).toBe(1);
  await userEvent.click(list().getByRole("button", { name: "Show Loop flow" }));
  expect(lines()).toBe(2);
  await userEvent.click(list().getByRole("button", { name: /^Loop flow/ }));
  expect(lines()).toBe(1);
  expect(list().queryByRole("button", { name: "Hide Loop flow" })).toBeNull();
});

test("finds a tag by a part of its name", async () => {
  show();
  await userEvent.type(screen.getByLabelText("Find a tag"), "loop");
  expect(list().getAllByRole("button")).toHaveLength(1);
  await userEvent.type(screen.getByLabelText("Find a tag"), "zzz");
  expect(list().getByText("No tag matches.")).toBeTruthy();
});

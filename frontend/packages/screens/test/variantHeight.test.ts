import assert from "node:assert/strict";
import { test } from "vitest";
import { emptySource } from "@uptimehmi/model/opc.ts";
import { blankPage, type Kind } from "@uptimehmi/model/screens.ts";
import { createWidget } from "@uptimehmi/screens/layout/createWidget.ts";
import { withVariant } from "@uptimehmi/screens/layout/variantHeight.ts";

const page = blankPage("main", "Main");
const made = (kind: Kind, patch: object = {}) => ({
  ...createWidget(kind, emptySource, page, "base"),
  ...patch,
});

test("a slim row grows into a card and shrinks back", () => {
  const slim = made("setpoint");
  const card = withVariant(slim, "card", page);
  assert.deepEqual([slim.h, card.h, card.style?.variant], [30, 100, "card"]);
  assert.equal(withVariant(card, "compact", page).h, 30);
});

test("a height chosen by hand stays when the content fits", () => {
  const card = withVariant(made("toggle", { h: 140 }), "card", page);
  assert.equal(card.h, 140);
  assert.equal(withVariant(card, "bare", page).h, 140);
});

test("a widget at the bottom of the page stays on it", () => {
  const card = withVariant(made("dropdown", { y: page.height - 30 }), "card", page);
  assert.equal(card.y + card.h, page.height);
});

test("a button keeps its height in every look", () => {
  assert.equal(withVariant(made("button"), "card", page).h, 30);
});

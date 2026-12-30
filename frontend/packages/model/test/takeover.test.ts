import { describe, expect, test } from "vitest";
import { demoEndpoint, parseSource } from "../src/opc.ts";
import { parseTakeover } from "../src/takeover.ts";

const tags = parseSource({
  endpoint: demoEndpoint,
  tags: ["ua_owner", "ua_client", "ua_server", "ua_step"].map((id) => ({
    id,
    label: id,
    unit: "",
    type: "number" as const,
    node: `ns=2;s=${id}`,
    writable: id !== "ua_owner",
    min: 0,
    max: 60000,
  })),
}).tags;
const settings = {
  owner: "ua_owner",
  clientBeat: "ua_client",
  serverBeat: "ua_server",
  step: "ua_step",
  resume: "ask",
  handBack: "auto",
};

describe("server takeover settings", () => {
  test("are optional", () => {
    expect(parseTakeover(undefined, tags)).toBeUndefined();
  });
  test("keep only the known fields", () => {
    expect(parseTakeover({ ...settings, other: 1 }, tags)).toEqual(settings);
  });
  test("ask before giving control back in projects saved before the choice existed", () => {
    const { handBack: _, ...old } = settings;
    expect(parseTakeover(old, tags)?.handBack).toBe("ask");
  });
  test.each([
    ["a missing tag", { step: "gone" }, "the running step"],
    ["a tag used twice", { step: "ua_client" }, "four different tags"],
    ["a read-only heartbeat", { clientBeat: "ua_owner" }, "must allow writes"],
    ["an unknown choice", { resume: "maybe" }, "interrupted sequence"],
    ["an unknown way back", { handBack: "maybe" }, "gets control back"],
  ])("refuse %s", (_name, patch, message) => {
    expect(() => parseTakeover({ ...settings, ...patch }, tags)).toThrow(message);
  });
  test("refuse tags on different PLCs", () => {
    const split = tags.map((tag) =>
      tag.id === "ua_step" ? { ...tag, endpoint: "opc.tcp://127.0.0.1:4999" } : tag,
    );
    expect(() => parseTakeover(settings, split)).toThrow("same PLC");
  });
});

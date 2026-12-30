import assert from "node:assert/strict";
import { test } from "vitest";
import {
  defaultSettings,
  describeState,
  plcWarning,
  rateWarnings,
  settingsProblem,
  signalsProblem,
  syncPlans,
} from "../src/features/datalog/logging.ts";
import { takeLaunchParts } from "../src/clientApp.ts";

const token = "abcdefghijklmnopqrstuvwxyz012345";

test("the launcher fragment is taken out of the hash and the view part is kept", () => {
  assert.deepEqual(takeLaunchParts(`#screens&logger=50123.${token}`), {
    hash: "screens",
    address: { port: 50123, token },
    goOn: undefined,
  });
  assert.deepEqual(takeLaunchParts(`#logger=50123.${token}`), {
    hash: "",
    address: { port: 50123, token },
    goOn: undefined,
  });
  assert.deepEqual(takeLaunchParts("#alarms"), {
    hash: "alarms",
    address: undefined,
    goOn: undefined,
  });
  assert.deepEqual(takeLaunchParts("#screens&logger=99999.short"), {
    hash: "screens",
    address: undefined,
    goOn: undefined,
  });
  assert.deepEqual(takeLaunchParts(`#logger=0.${token}`), {
    hash: "",
    address: undefined,
    goOn: undefined,
  });
});

test("settings need signals, an offered rate, a format, a rotation and a full folder", () => {
  const valid = { ...defaultSettings("C:\\Logs"), tags: ["level"] };
  assert.equal(settingsProblem(valid), null);
  assert.equal(settingsProblem({ ...valid, directory: "\\\\plant\\share\\logs" }), null);
  assert.equal(settingsProblem({ ...valid, directory: "/var/log/uptimehmi" }), null);
  assert.match(settingsProblem({ ...valid, tags: [] }) ?? "", /at least one signal/);
  assert.equal(settingsProblem({ ...valid, tags: [], enabled: false }), null);
  assert.match(settingsProblem({ ...valid, rate: 3 }) ?? "", /1, 2, 5 or 10 Hz/);
  assert.match(settingsProblem({ ...valid, formats: [] }) ?? "", /CSV, SQLite/);
  assert.match(settingsProblem({ ...valid, rotation: 30 }) ?? "", /new CSV file/);
  assert.match(settingsProblem({ ...valid, directory: "logs" }) ?? "", /full folder path/);
});

test("server logging needs no folder, and settings start reading from the server", () => {
  const server = { ...defaultSettings(""), tags: ["level"] };
  assert.equal(server.source, "server");
  assert.equal(signalsProblem(server), null);
  assert.match(settingsProblem(server) ?? "", /full folder path/);
  assert.match(signalsProblem({ ...server, rate: 3 }) ?? "", /1, 2, 5 or 10 Hz/);
  assert.deepEqual(
    syncPlans.map(([minutes]) => minutes),
    [0, 15, 60, 360, 1440],
  );
});

test("reading the PLC directly warns about signals the PLC does not have", () => {
  assert.equal(plcWarning(["ua_p"], ["ua_p"]), null);
  assert.match(
    plcWarning(["ua_p", "level"], ["ua_p"]) ?? "",
    /^1 selected signal is not read from the PLC/,
  );
  assert.match(plcWarning(["level", "flow"], []) ?? "", /^2 selected signals are not/);
  const waiting = {
    state: "waiting",
    error: "PLC · Opening session…",
    rows: 0,
    blank: 0,
    lastRow: null,
    file: null,
    sources: null,
  } as const;
  assert.match(
    describeState({ ...waiting, config: { ...defaultSettings("C:\\Logs"), source: "plc" } }),
    /^Waiting for the PLC/,
  );
  assert.match(describeState({ ...waiting, config: null }), /^Waiting for the server/);
  assert.equal(
    describeState({ ...waiting, state: "off", config: null }, "on the server"),
    "Logging is off on the server",
  );
});

test("rates faster than a source are called out instead of hidden", () => {
  const online = { simulator: 2, opc: 9.8, opcState: "online" };
  assert.deepEqual(rateWarnings(2, ["level", "ua_p"], ["ua_p"], online, 2), []);
  const [simulator] = rateWarnings(10, ["level", "flow"], ["ua_p"], online, 10);
  assert.match(simulator, /^2 simulator signals update 2 times a second\. At 10 Hz/);
  assert.deepEqual(rateWarnings(10, ["ua_p"], ["ua_p"], online, 10), []);
  assert.match(
    rateWarnings(10, ["ua_p"], ["ua_p"], { ...online, opc: 4.2 }, 10)[0],
    /about 4.2 reads a second/,
  );
  assert.deepEqual(
    rateWarnings(10, ["ua_p"], ["ua_p"], { ...online, opc: 1 }, 1),
    [],
    "a slower logger says nothing about the faster rate",
  );
  assert.match(
    rateWarnings(5, ["ua_p"], ["ua_p"], { simulator: 2, opc: null, opcState: "off" }, null)[0],
    /not connected/,
  );
});

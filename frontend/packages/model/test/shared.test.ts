import assert from "node:assert/strict";
import { test } from "vitest";
import {
  alarmCondition,
  alarmLimit,
  maxDelayMs,
  parseAlarms,
  parseShelve,
  type AlarmRule,
} from "@uptimehmi/model/alarms.ts";
import { parseNotifySettings, type NotifyInput } from "@uptimehmi/model/notify.ts";
import { nodeId, parseSource, writesPlc, type Mapping } from "@uptimehmi/model/opc.ts";
import {
  defaultProgram,
  limits,
  noSimulator,
  parseProgram,
  type Step,
} from "@uptimehmi/model/program.ts";
import { acceptsTag, buttonAccepts } from "@uptimehmi/model/screens.ts";
import { tags } from "@uptimehmi/model/tags.ts";

// The panel validates with these modules before the station revalidates with its Python twins.
const program = (...steps: Step[]) => ({ name: "Test", steps });
const write: Step = { kind: "write", tag: "speed", value: 70 };
const wait: Step = { kind: "wait", seconds: 1 };
const until: Step = { kind: "until", tag: "level", op: ">=", value: 67, timeout: 1 };
const jump: Step = { kind: "jump", tag: "pump", op: "==", value: true, to: 1 };

test("program parser enforces size, tag types, ranges, timing and valid destinations", () => {
  for (const input of [
    null,
    {},
    program(),
    { ...program(wait), name: " " },
    { ...program(wait), name: "x".repeat(limits.name + 1) },
    { name: "Test", steps: Array(limits.steps + 1).fill(wait) },
    { name: "Test", steps: [null] },
    { name: "Test", steps: [{ kind: "script" }] },
    program({ ...write, tag: "level" }),
    program({ ...write, value: true }),
    program({ ...write, value: 101 }),
    program({ ...write, value: NaN }),
    program({ ...wait, seconds: 0 }),
    program({ ...wait, seconds: 0.7 }),
    program({ ...until, timeout: limits.seconds + 1 }),
    program({ ...until, value: Infinity }),
    program({ ...until, value: false }),
    program({ ...until, value: -1 }),
    program({ ...until, tag: "unknown" }),
    program({ ...jump, op: "<" }),
    program({ ...jump, to: 2 }),
    program({ ...jump, to: 1.5 }),
    program(wait, { kind: "repeat", times: 1, to: 2 }),
    program(wait, { kind: "repeat", times: limits.repeats + 1, to: 1 }),
  ])
    assert.throws(() => parseProgram(input), Error);
  assert.deepEqual(parseProgram(defaultProgram), defaultProgram);
});

const pump = {
  id: "pump-on",
  label: "Pump running",
  tag: "pump",
  severity: "critical",
  enabled: true,
  kind: "state",
  state: true,
} satisfies AlarmRule;
const pressure = {
  id: "pressure-low",
  label: "Low pressure",
  tag: "ua_pressure",
  severity: "warning",
  enabled: true,
  kind: "low",
  threshold: 2,
  hysteresis: 0.5,
} satisfies AlarmRule;
const mapped: Mapping = {
  id: "ua_pressure",
  node: "ns=1;s=Pressure",
  type: "number",
  label: "Pressure",
  unit: "bar",
  min: 0,
  max: 10,
  writable: false,
};

test("alarm rules are unique, bounded and typed; invalid samples never imply clear", () => {
  assert.throws(() => parseAlarms([pump, pump], tags), /unique/);
  assert.throws(() => parseAlarms(Array(alarmLimit + 1).fill(pump), tags), /up to/);
  for (const invalid of [
    null,
    { ...pump, label: " " },
    { ...pump, id: "two words" },
    { ...pump, label: "bad\nlabel" },
    { ...pump, tag: "level" },
    { ...pump, severity: "other" },
    { ...pump, enabled: 1 },
    { ...pump, state: 0 },
    { ...pump, action: "write" },
    { ...pump, kind: "other" },
    { ...pressure, tag: "drain" },
    { ...pressure, threshold: NaN },
    { ...pressure, threshold: 11 },
    { ...pressure, hysteresis: -1 },
    { ...pressure, hysteresis: Infinity },
    { ...pressure, hysteresis: 9 },
  ])
    assert.throws(() => parseAlarms([invalid as AlarmRule], [...tags, mapped]));
  for (const bad of [null, undefined, false, "2", NaN, Infinity]) {
    assert.equal(alarmCondition({ ...pressure, hysteresis: 0 }, bad), "unavailable");
  }
  assert.equal(alarmCondition({ ...pressure, hysteresis: 0 }, 2), "raise");
});

// Mirrors test_alarm_levels_info_severity_and_options_round_trip_with_defaults_omitted in test_alarms.py.
test("HiHi and LoLo levels, info severity and delay/notify options match the station parser", () => {
  const signals = [...tags, mapped];
  const hihi = {
    ...pressure,
    id: "p-hihi",
    kind: "hihi",
    threshold: 9,
    severity: "info",
  } satisfies AlarmRule;
  const lolo = { ...pressure, id: "p-lolo", kind: "lolo", threshold: 1 } satisfies AlarmRule;
  assert.deepEqual(parseAlarms([hihi, lolo], signals), [hihi, lolo]);
  assert.deepEqual(parseAlarms([{ ...pump, onDelayMs: 0, offDelayMs: 0, notify: false }], tags), [
    pump,
  ]);
  const tuned = {
    ...pump,
    onDelayMs: 5000,
    offDelayMs: maxDelayMs,
    notify: true,
  } satisfies AlarmRule;
  assert.deepEqual(parseAlarms([tuned], tags), [tuned]);
  for (const invalid of [
    { ...pump, onDelayMs: -1 },
    { ...pump, offDelayMs: maxDelayMs + 1 },
    { ...pump, onDelayMs: 1.5 },
    { ...pump, onDelayMs: true },
    { ...pump, onDelayMs: null },
    { ...pump, notify: 1 },
    { ...hihi, threshold: 1, hysteresis: 2 },
    { ...lolo, threshold: 9, hysteresis: 2 },
  ])
    assert.throws(() => parseAlarms([invalid as AlarmRule], signals));
  assert.deepEqual(
    [9, 8.6, 8.5].map((v) => alarmCondition(hihi, v)),
    ["raise", "hold", "clear"],
  );
  assert.deepEqual(
    [1, 1.4, 1.5].map((v) => alarmCondition(lolo, v)),
    ["raise", "hold", "clear"],
  );
  assert.deepEqual(parseShelve(null, " Maintenance "), { minutes: null, reason: "Maintenance" });
  for (const [minutes, reason] of [
    [30, "x"],
    [true, "x"],
    [15, " "],
    [15, "a\nb"],
    [15, "x".repeat(121)],
  ]) {
    assert.throws(() => parseShelve(minutes, reason));
  }
});

// Mirrors test_settings_validate_keep_the_stored_password_and_never_return_it in test_notify.py.
test("notification settings validate like the station", () => {
  const settings: NotifyInput = {
    minSeverity: "warning",
    onClear: false,
    email: {
      enabled: true,
      host: "smtp.example.com",
      port: 587,
      security: "starttls",
      username: "hmi",
      from: "hmi@example.com",
      to: ["ops@example.com", "lead@example.com"],
      password: "secret-pass",
    },
    webhook: {
      enabled: true,
      urls: ["https://hooks.example.com/services/T0/B0/XYZ"],
      template: '{"text": "{{text}}", "extra": ["{{severity}}", 1]}',
    },
  };
  assert.deepEqual(parseNotifySettings(settings), settings);
  const { password: _, ...keep } = settings.email;
  assert.deepEqual(parseNotifySettings({ ...settings, email: keep }).email, keep);
  const { email, webhook } = settings;
  for (const [invalid, message] of [
    [{ minSeverity: "debug" }, /minimum severity/],
    [{ email: { ...email, port: 0 } }, /port/],
    [{ email: { ...email, security: "ssl" } }, /security/],
    [{ email: { ...email, to: ["not-an-address"] } }, /email addresses/],
    [{ email: { ...email, to: ["user@localhost"] } }, /email addresses/],
    [{ email: { ...email, to: ["a@b.co\r\nBcc: x@y.z"] } }, /email addresses/],
    [{ email: { ...email, to: [] } }, /recipient/],
    [{ email: { ...email, to: Array(17).fill("a@b.co") } }, /16/],
    [{ email: { ...email, host: "" } }, /SMTP host/],
    [{ webhook: { ...webhook, urls: ["ftp://x.example"] } }, /http/],
    [{ webhook: { ...webhook, urls: ["https://"] } }, /http/],
    [{ webhook: { ...webhook, urls: [] } }, /webhook URL/],
    [{ webhook: { ...webhook, template: "{nope" } }, /JSON/],
    [{ webhook: { ...webhook, template: "3" } }, /JSON/],
    [{ onClear: "yes" }, /Invalid notification/],
    [{ email: null }, /Expected/],
  ] as const)
    assert.throws(
      () => parseNotifySettings({ ...settings, ...invalid } as unknown as NotifyInput),
      message,
    );
});

test("NodeIds and mappings are validated exactly", () => {
  const endpoint = "opc.tcp://127.0.0.1:4849/test";
  for (const invalid of ["ns=65536;i=1", "i=4294967296", "s=", "ns=1;s=abc\n", "RootFolder"]) {
    assert.throws(() => nodeId(invalid));
  }
  for (const invalid of [
    { id: "speed" },
    { writable: 1 },
    { writable: "true" },
    { max: NaN },
    { min: 10 },
    { label: "" },
    { type: "string" },
  ]) {
    assert.throws(() => parseSource({ endpoint, tags: [{ ...mapped, ...invalid } as Mapping] }));
  }
  assert.throws(
    () => parseSource({ endpoint, tags: [mapped, { ...mapped, id: "ua_other" }] }),
    /already mapped/,
  );
  assert.throws(() => parseSource({ endpoint, tags: Array(257).fill(mapped) }), /256/);
  const many = Array.from({ length: 33 }, (_, i) => ({
    ...mapped,
    id: `ua_t${i}`,
    node: `ns=1;s=T${i}`,
  }));
  assert.equal(parseSource({ endpoint, tags: many }).tags.length, 33);
});

test("display decimals are optional whole numbers on numeric mappings", () => {
  const endpoint = "opc.tcp://127.0.0.1:4849/test";
  assert.equal("decimals" in parseSource({ endpoint, tags: [mapped] }).tags[0], false);
  assert.equal(parseSource({ endpoint, tags: [{ ...mapped, decimals: 2 }] }).tags[0].decimals, 2);
  const run: Mapping = {
    id: "ua_run",
    node: "ns=1;s=Run",
    type: "boolean",
    label: "Run",
    unit: "",
    min: 0,
    max: 1,
    writable: false,
  };
  for (const tag of [
    { ...mapped, decimals: 7 },
    { ...mapped, decimals: -1 },
    { ...mapped, decimals: 1.5 },
    { ...mapped, decimals: null },
    { ...mapped, decimals: true },
    { ...run, decimals: 1 },
  ]) {
    assert.throws(() => parseSource({ endpoint, tags: [tag as Mapping] }), /Decimals/);
  }
});

test("deadbands are optional non-negative amounts within the range of numeric mappings", () => {
  const endpoint = "opc.tcp://127.0.0.1:4849/test";
  assert.equal("deadband" in parseSource({ endpoint, tags: [mapped] }).tags[0], false);
  assert.equal(
    parseSource({ endpoint, tags: [{ ...mapped, deadband: 0.5 }] }).tags[0].deadband,
    0.5,
  );
  assert.equal(parseSource({ endpoint, tags: [{ ...mapped, deadband: 0 }] }).tags[0].deadband, 0);
  const run: Mapping = {
    id: "ua_run",
    node: "ns=1;s=Run",
    type: "boolean",
    label: "Run",
    unit: "",
    min: 0,
    max: 1,
    writable: false,
  };
  for (const tag of [
    { ...mapped, deadband: -0.1 },
    { ...mapped, deadband: mapped.max - mapped.min + 1 },
    { ...mapped, deadband: Infinity },
    { ...mapped, deadband: null },
    { ...mapped, deadband: true },
    { ...mapped, deadband: "1" },
    { ...run, deadband: 1 },
  ]) {
    assert.throws(() => parseSource({ endpoint, tags: [tag as Mapping] }), /Deadband/);
  }
});

test("write roles are optional on writable mappings and reject unknown roles", () => {
  const endpoint = "opc.tcp://127.0.0.1:4849/test";
  const writable = { ...mapped, writable: true };
  assert.equal("writeRoles" in parseSource({ endpoint, tags: [writable] }).tags[0], false);
  assert.deepEqual(
    parseSource({ endpoint, tags: [{ ...writable, writeRoles: ["engineer"] }] }).tags[0].writeRoles,
    ["engineer"],
  );
  for (const tag of [
    { ...writable, writeRoles: [] },
    { ...writable, writeRoles: ["viewer"] },
    { ...writable, writeRoles: ["engineer", "engineer"] },
    { ...mapped, writeRoles: ["engineer"] },
  ]) {
    assert.throws(() => parseSource({ endpoint, tags: [tag as Mapping] }), /Write roles/);
  }
});

test("HMI writes are opt-in per mapping and legacy mappings load read-only", () => {
  const endpoint = "opc.tcp://127.0.0.1:4849/test";
  const { writable: _, ...legacy } = mapped;
  assert.equal(parseSource({ endpoint, tags: [legacy as Mapping] }).tags[0].writable, false);
  assert.equal(parseSource({ endpoint, tags: [mapped] }).tags[0].writable, false);
  const granted = parseSource({ endpoint, tags: [{ ...mapped, writable: true }] }).tags[0];
  assert.equal(granted.writable, true);
  assert.equal(writesPlc(granted), true);
  assert.equal(writesPlc(mapped), false);
  assert.equal(writesPlc(tags.find((t) => t.id === "speed")!), false);
});

test("controls bind only to writable tags; read-only PLC tags stay display-only", () => {
  const run: Mapping = {
    id: "ua_run",
    node: "ns=1;s=Run",
    type: "boolean",
    label: "Run",
    unit: "",
    min: 0,
    max: 1,
    writable: false,
  };
  const setpoint = { ...mapped, id: "ua_sp", node: "ns=1;s=Setpoint" };
  for (const kind of ["toggle", "button"] as const) {
    assert.equal(acceptsTag(kind, run), false);
    assert.equal(acceptsTag(kind, { ...run, writable: true }), true);
  }
  assert.equal(acceptsTag("indicator", run), true);
  for (const kind of ["setpoint", "slider"] as const) {
    assert.equal(acceptsTag(kind, setpoint), false);
    assert.equal(acceptsTag(kind, { ...setpoint, writable: true }), true);
  }
  assert.equal(acceptsTag("gauge", setpoint), true);
  for (const action of ["write", "toggle", "momentary"] as const) {
    assert.equal(buttonAccepts(action, run), false);
    assert.equal(buttonAccepts(action, { ...run, writable: true }), true);
  }
  assert.equal(buttonAccepts("write", { ...setpoint, writable: true }), true);
  assert.equal(buttonAccepts("toggle", { ...setpoint, writable: true }), false);
});

test("sequences write only PLC tags marked writable and read any mapped tag", () => {
  const setpoint: Mapping = { ...mapped, id: "ua_sp", node: "ns=1;s=Setpoint", writable: true };
  const mappings = [mapped, setpoint];
  const reads: Step = { kind: "until", tag: "ua_pressure", op: ">=", value: 2, timeout: 5 };
  const plc = program({ kind: "write", tag: "ua_sp", value: 1.5 }, reads);
  assert.deepEqual(parseProgram(plc, { mappings }), plc);
  assert.throws(
    () => parseProgram(program({ kind: "write", tag: "ua_sp", value: 1 })),
    /read-only/,
  );
  assert.throws(
    () => parseProgram(program({ kind: "write", tag: "ua_pressure", value: 1 }), { mappings }),
    /read-only/,
  );
  for (const value of [11, -1, NaN, true]) {
    assert.throws(() =>
      parseProgram(program({ kind: "write", tag: "ua_sp", value } as Step), { mappings }),
    );
  }
  assert.throws(
    () => parseProgram(program({ ...reads, value: 11 }), { mappings }),
    /between 0 and 10/,
  );
});

test("a client PC host accepts PLC tags only", () => {
  const setpoint: Mapping = { ...mapped, id: "ua_sp", node: "ns=1;s=Setpoint", writable: true };
  const rules = { mappings: [mapped, setpoint], simulator: false };
  const plc = program({ kind: "write", tag: "ua_sp", value: 1 }, wait);
  assert.deepEqual(parseProgram(plc, rules), plc);
  for (const step of [write, until, jump]) {
    assert.throws(() => parseProgram(program(step), rules), new RegExp(noSimulator));
  }
  assert.deepEqual(
    parseProgram(program(write, until), { ...rules, simulator: true }),
    program(write, until),
  );
});

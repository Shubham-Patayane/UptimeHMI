# Project schema

An UptimeHMI project is a single JSON document (`Project` in `frontend/packages/model/src/protocol.ts`) validated identically by TypeScript (`frontend/packages/model/src/*.ts`) and Python (the matching modules under `backend/station/`). Every limit, allowed value, and backward-compatibility default below is enforced on both sides.

## Contents

- [Top-level `Project` object](#top-level-project-object)
- [Built-in simulator tags (`tags.ts`)](#built-in-simulator-tags-tagsts)
- [OPC UA source (`opc.ts`)](#opc-ua-source-opcts)
- [Modbus TCP source (`modbus.ts`)](#modbus-tcp-source-modbusts)
- [Screens layout (`screens.ts`)](#screens-layout-screensts)
- [Sequence program (`program.ts`)](#sequence-program-programts)
- [Alarm rules (`alarms.ts`)](#alarm-rules-alarmsts)
- [Virtual tags and event scripts (`virtual.ts`)](#virtual-tags-and-event-scripts-virtualts)
- [Tags shared between projects (`sharedTags.ts`)](#tags-shared-between-projects-sharedtagsts)
- [Reports (`reports.ts`)](#reports-reportsts)
- [Notifications (`notify.ts`)](#notifications-notifyts)
- [Runtime records (`records.ts`)](#runtime-records-recordsts)
- [Minimal valid project example](#minimal-valid-project-example)
- [TypeScript and Python parity](#typescript-and-python-parity)
- [Related](#related)

## Top-level `Project` object

| Field         | Type                | Limits / rules                                                                                                                                                                                                                                                                                                                                                                                                          | Backward-compat default                                         |
| ------------- | ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| `name`        | `string`            | 1–48 printable chars (no control chars), trimmed                                                                                                                                                                                                                                                                                                                                                                        | Required                                                        |
| `layout`      | `Layout`            | Pages, optional template, components, theme/font, translations                                                                                                                                                                                                                                                                                                                                                          | Required                                                        |
| `program`     | `Program`           | Sequence name and 1–64 steps                                                                                                                                                                                                                                                                                                                                                                                            | Required                                                        |
| `recipes`     | `Preset[]`          | The presets, under the name they had first; 0–32 items; unique case-insensitive `name` (1–48 chars); optional `target` (10–95) and `speed` (15–100), present together; optional `values`, an object of OPC UA tag ID → value, where each tag is a writable mapping and each value has its type and lies in its range. A preset has the simulator pair, `values`, or both; `values` is left out while empty, so simulator-only presets saved earlier parse unchanged | Required                                                        |
| `opc`         | `Source`            | `endpoint`, optional extra `endpoints`, and 0–256 `tags`                                                                                                                                                                                                                                                                                                                                                                | `{ endpoint: "opc.tcp://127.0.0.1:4848/uptimehmi", tags: [] }` |
| `modbus`      | `ModbusSource?`     | Optional. 0–32 `devices` and 0–256 `mb_` `tags`                                                                                                                                                                                                                                                                                                                                                                         | Omitted                                                         |
| `alarms`      | `AlarmRule[]`       | 0–64 rules                                                                                                                                                                                                                                                                                                                                                                                                              | `tankAlarms` (2 default tank level rules)                       |
| `reports`     | `ReportDef[]`       | 0–16 report definitions                                                                                                                                                                                                                                                                                                                                                                                                 | `[]`                                                            |
| `virtualTags` | `VirtualTag[]`      | 0–64 calculated tags                                                                                                                                                                                                                                                                                                                                                                                                    | `[]`                                                            |
| `scripts`     | `EventScript[]`     | 0–32 event scripts                                                                                                                                                                                                                                                                                                                                                                                                      | `[]`                                                            |
| `takeover`    | `TakeoverSettings?` | `{ owner, clientBeat, serverBeat, step, resume, handBack? }`: four different numeric OPC UA tag IDs on one PLC, all but `owner` writable; `resume` and `handBack` are `"ask"` or `"auto"`. See [Let the server take over](../guide/server-and-clients.md#let-the-server-take-over)                                                                                                                                                                 | omitted (off)                                                   |
| `themes`      | `AppTheme[]?`       | Optional. 0–16 app themes, each with a unique `id` and `name` (1–32 chars), `scheme` (`light` or `dark`) and the 16 `colors` listed under `appThemeColors` in `contracts/layout.json`, as `#rrggbb`                                                                                                                                                                                                                     | Omitted                                                         |

## Built-in simulator tags (`tags.ts`)

| `id`          | `label`           | `unit`  | `type`    | `min` | `max` | `writable` |
| ------------- | ----------------- | ------- | --------- | ----- | ----- | ---------- |
| `level`       | Tank level        | `%`     | `number`  | `0`   | `100` | `false`    |
| `flow`        | Inlet flow        | `L/min` | `number`  | `0`   | `120` | `false`    |
| `temperature` | Water temperature | `°C`    | `number`  | `0`   | `60`  | `false`    |
| `pressure`    | Line pressure     | `bar`   | `number`  | `0`   | `6`   | `false`    |
| `pump`        | Feed pump         | `""`    | `boolean` | `0`   | `1`   | `true`     |
| `target`      | Target level      | `%`     | `number`  | `10`  | `95`  | `true`     |
| `speed`       | Pump speed        | `%`     | `number`  | `15`  | `100` | `true`     |
| `drain`       | Drain valve       | `""`    | `boolean` | `0`   | `1`   | `true`     |

## OPC UA source (`opc.ts`)

| Field                    | Type                                       | Rules / limits                                                                                                                                            |
| ------------------------ | ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `endpoint`               | `string`                                   | `opc.tcp://host:port[/path]`, max 256 chars, port 1–65535, no credentials.                                                                                |
| `tags`                   | `Mapping[]`                                | Up to `tagLimit = 256` items. Unique `id`; `node` unique per PLC.                                                                                         |
| `Mapping.id`             | `string`                                   | Matches `/^ua_[\w-]{1,40}$/`.                                                                                                                             |
| `Mapping.node`           | `string`                                   | String (`s=`), numeric (`i=`, 0–4294967295), or GUID (`g=`) NodeId with optional `ns=0..65535;`, max 256 chars.                                           |
| `Mapping.label` / `unit` | `string`                                   | Printable, no control chars; `label` 1–48 chars, `unit` 0–16 chars.                                                                                       |
| `Mapping.type`           | `'number' \| 'boolean'`                    | Scalar data type.                                                                                                                                         |
| `Mapping.min` / `max`    | `number`                                   | Finite numbers with `min < max` and finite `max - min`.                                                                                                   |
| `Mapping.writable`       | `boolean`                                  | Defaults to `false` if omitted in older configs.                                                                                                          |
| `Mapping.decimals`       | `number?`                                  | Optional integer `0..6` (`maxDecimals = 6`), numeric tags only; omitted for automatic precision.                                                          |
| `Mapping.deadband`       | `number?`                                  | Optional absolute deadband for the OPC UA subscription, numeric tags only, `0..(high - low)`; omitted to report every change.                             |
| `Mapping.writeRoles`     | `('operator' \| 'engineer' \| 'admin')[]?` | Optional non-empty unique list of roles that may write a writable tag. Omitted keeps the usual operator-or-higher check.                                  |
| `Mapping.endpoint`       | `string?`                                  | Optional extra PLC on this project. Must be the primary `endpoint` or one of `endpoints`. Omitted keeps the primary PLC. NodeIds are unique per endpoint. |
| `Source.endpoints`       | `string[]?`                                | Up to 16 extra OPC UA endpoints. Omitted keeps a one-endpoint project.                                                                                    |
| `Source.names`           | `Record<string, string>?`                  | Optional name per PLC address, 1–40 chars, unique ignoring case. Only addresses in `endpoint` or `endpoints`.                                             |

## Modbus TCP source (`modbus.ts`)

| Field                        | Type                                                      | Rules / limits                                                                                           |
| ---------------------------- | --------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `devices`                    | `ModbusDevice[]`                                          | Up to 32 items. Unique `id` and unique `name` (upper and lower case count as the same).                  |
| `ModbusDevice.id`            | `string`                                                  | 1–40 characters: `a-z`, digits, `_` and `-`.                                                             |
| `ModbusDevice.name`          | `string`                                                  | 1–48 characters.                                                                                         |
| `ModbusDevice.host`          | `string`                                                  | 1–253 characters: letters, digits and `.-:_`.                                                            |
| `ModbusDevice.port`          | `number`                                                  | 1–65535. Devices use 502; the simulated tank uses 5020.                                                  |
| `ModbusDevice.unit`          | `number`                                                  | 0–255. Defaults to 1.                                                                                    |
| `ModbusDevice.wordOrder`     | `'high' \| 'low'`                                         | Which half of a 32-bit number comes first. Defaults to `high`.                                           |
| `tags`                       | `ModbusTag[]`                                             | Up to 256 items. Unique `mb_` ids.                                                                       |
| `ModbusTag.id`               | `string`                                                  | Starts with `mb_`, at most 43 characters.                                                                |
| `ModbusTag.device`           | `string`                                                  | The `id` of one of the devices.                                                                          |
| `ModbusTag.table`            | `'holding' \| 'input' \| 'coil' \| 'discrete'`            | Numbers use the two register tables. Booleans use coils and discrete inputs, or one `bit` of a register. |
| `ModbusTag.address`          | `number`                                                  | 0–65535, counted from 0.                                                                                 |
| `ModbusTag.format`           | `'uint16' \| 'int16' \| 'uint32' \| 'int32' \| 'float32'` | Numbers only. Defaults to `uint16`.                                                                      |
| `ModbusTag.scale` / `offset` | `number?`                                                 | Numbers only. Value = raw × `scale` + `offset`.                                                          |
| `ModbusTag.bit`              | `number?`                                                 | Booleans in a register only, 0–15.                                                                       |
| `ModbusTag.decimals`         | `number?`                                                 | As for `Mapping.decimals`.                                                                               |
| `ModbusTag.writable`         | `boolean`                                                 | Defaults to `false`. Only holding registers and coils can be written.                                    |

A project saved with a single device has `host`, `port`, `unit` and `wordOrder` beside `tags`. Both parsers turn that into one device named `Modbus device` with the ID `device1`.

The parsers in `modbus.ts` and `opc/modbus.py` accept the same documents.

S7 and MQTT are named driver slots only. A project cannot select them in this release.

## Screens layout (`screens.ts`)

### Limits

| Constant                        | Value            | Constant                         | Value        |
| ------------------------------- | ---------------- | -------------------------------- | ------------ |
| `pages`                         | `32`             | `widgets` (per page)             | `120`        |
| `layers` (per page)             | `8`              | `name` / `label`                 | `32` / `48`  |
| `minSize`                       | `20` px          | `grid`                           | `10` px      |
| `screenWidth`                   | `320..3840`      | `screenHeight`                   | `240..8000`  |
| `imageData`                     | `200_000` chars  | `imageUrl`                       | `2048` chars |
| `svgMarkup`                     | `200_000` chars  | `svgBindings`                    | `32`         |
| `alarmRows`                     | `50`             | `tableColumns`                   | `32`         |
| `expression`                    | `200` chars      | `components` / `params`          | `32` / `16`  |
| `diagramItems` / `diagramPipes` | `10` / `16`      | `pipePoints`                     | `32`         |
| `cameraRefresh`                 | `250..60_000` ms | `customProps` / `customText`     | `32` / `500` |
| `maxThresholds`                 | `8`              | `maxRadius` / `maxStyleDecimals` | `40` / `6`   |
| `stateText`                     | `24` chars       | `chartBars`                      | `12`         |
| `options`                       | `16`             | `outside`                        | `1000` px    |
| `note`                          | `200` chars      |                                  |              |

### Pages, layers, components, and widgets

- **Page**: `{ id, name, width, height, scaling?, useTemplate, layers, widgets }`. `scaling`: `'fit-width' | 'fit' | 'fixed' | 'reflow'` (`'fit-width'` when missing; new pages use `'reflow'`). `reflow` scales like `fit` (or `fit-width` for a page much taller than the screen) from 1024 px (or the page width, if smaller) and restacks the widgets below that: two columns from 600 px, one below; see [Responsive pages](../guide/screen-designer.md#responsive-pages).
- **Layer**: `{ id, name, tag, locked }`. If `tag` is set (boolean tag), the layer is visible at runtime only while that tag is `true`.
- **Component**: `{ id, name, width, height, params, layers, widgets }`. Parameters (`{ id, name, type: 'number' | 'boolean', writable }`) are referenced inside component widgets with `$<paramId>`.
- **Widget common fields**: `{ id, kind, label, tag, layer, x, y, w, h, style?, binds?, behavior? }`. Optional `binds` maps `label` or a bindable card field to `{ from: 'tag', tag }`, `{ from: 'expr', expr }` or `{ from: 'role', role }`. Existing tag bindings stay on `tag`. Packed kinds store extra fields in `props`.
- **Widget `behavior` (`WidgetBehavior`)**: optional, and left out while empty; every part is optional too. `showWhile` `{ tag, on }` shows the widget at runtime only while that boolean tag equals `on`. `confirm` (`true`) asks before a write; not on a momentary button. `roles` lists who may use the control (`'operator' | 'engineer' | 'admin'`, each once). `min` / `max` narrow the tag's range for this control. `click` `{ action, target }` opens something on widgets that are not controls: `action` is one of `clickActions` (`'page' | 'dialog' | 'trend'`), `target` a page id or `""`, always `""` for `trend`, which needs a numeric `tag`. `note` is a remark for engineers (1–`note` characters). `confirm`, `roles`, `min` and `max` act on the screen only; the station checks the tag's own `writeRoles`, `min` and `max`.
- **Widget position**: whole pixels. A widget may lie up to `outside` pixels beyond each edge of its page, component or template, so `x` and `y` can be negative. Panels leave out a widget that is entirely off the page and cut off one that hangs over the edge.
- **Widget `style` (`WidgetStyle`)**: `fill`, `stroke`, `text`, `accent` (CSS colors or `""`), `radius` (0–40, default 10), `hideHeader` (default `false`), `valueMap`, `expression`, `variant` (`'card' | 'compact' | 'bare' | 'tile' | 'pill' | 'status'`; `tile` is for `reading` only, `pill` for `indicator` only, `status` for both), `size` (`'sm' | 'md' | 'lg'`), `showState` (default `true`), optional `thresholds` (`ThresholdRule[]`), and optional display overrides (`font`, `valueSize`, `decimals`, `showUnit`, `labelPosition`, `align`, `sparkline`, `icon`, `ring`, `onText`, `offText`, `filled`, `format`). Optional keys are left out when they hold their default.
- **Display fonts and formats**: `font` is one of `styleFonts` (`'theme' | 'inter' | 'mono' | 'condensed' | 'roboto' | 'plex' | 'grotesk' | 'barlow' | 'jetbrains'`, default `'theme'` follows the project font). `format` is `'number' | 'duration'` (default `'number'`); `duration` shows a value in seconds as `m:ss` below an hour and `h:mm` from an hour up.
- **`ThresholdRule`**: `{ op, value, color, blink?, fill? }`. `op` is `'>=' | '>' | '<=' | '<' | '=='`; `color` is `#rrggbb`. `blink` and `fill` are left out while `false`; `fill` paints the whole widget in `color`. Boolean values compare as `1` and `0`.
- **Dashboard style options**: `icon` (`''` or one of `styleIcons`: `droplet`, `flame`, `thermometer`, `gauge`, `zap`, `box`, `layers`, `timer`, `coffee`, `fan`, `package`, `activity`, `wind`, `power`, `alert-triangle`, `check-circle`, `clock`, `cpu`, `battery`, `settings`; default `''` keeps the widget's own icon), `ring` (boolean, default `false`; full-ring radial gauge), `onText` / `offText` (up to `stateText` printable characters, default `''` shows On / Off), `filled` (boolean, default `false`; solid accent button).
- **Reflow options** (used only on `reflow` pages and the template): `span` is one of `reflowSpans` (`'auto' | 'full'`, default `'auto'`; `full` takes the whole width of a restacked page) and sits with the display overrides. `hideOn` is an optional list of `reflowDevices` (`'tablet' | 'phone'`), each at most once, stored in that order and left out while empty; the widget is left out on those screens.
- **Layout `theme` (`ScreenTheme`)**: optional `{ accent, background, surface, text, radius }`. Colours are `""` (follow the app theme) or `#rrggbb`; `radius` is `0..maxRadius`, default `10`. Left out of the layout when every field is at its default (`defaultTheme`). Widget style colours and radius override the theme.
- **Layout `font` and `valueFont`**: `font` is one of `projectFonts` (`'inter' | 'system' | 'mono' | 'condensed' | 'roboto' | 'plex' | 'grotesk' | 'barlow' | 'jetbrains'`), left out while `'inter'`. `valueFont` is `'theme'` or one of `projectFonts` and sets the font of values on every screen; left out while `'theme'` (values follow `font`).
- **Layout `translations` (`Translations`, `frontend/packages/model/src/translations.ts` ↔ `backend/station/core/translations.py`)**: optional `{ languages, texts }` that translates operator screen text. `languages` lists distinct codes from `screenLanguages` (`'en' | 'fr'`, the app's language picker). `texts` maps a source text to `{ <language>: translation }`, so a text used on many screens is translated once. Limits (`translationLimits`): up to `2000` source texts. Each source text has 1–`500` printable characters without leading or trailing spaces. Each translation is up to `500` printable characters and is trimmed. A translation must use an enabled language. Empty translations, and source texts left without any, are dropped. The block is left out while `languages` is empty, so layouts saved before translations existed parse unchanged. At runtime, a text with no translation in the panel language shows as written. Translated fields are page names and the widget fields `label`, `onText`, `offText`, `caption`, `placeholder` and `title` at any depth, for example chart bar labels. Value-map texts are translated too.
- **65 widget `kinds`**, each declared by a widget card in `contracts/widget-cards.json`. TypeScript and Python both load that file. A new packed kind is added by copying the Badge card; a new drawn kind adds a card, a renderer module and a registry entry. `kinds` and `KINDS` come from that list:
  - Plain kinds (no extra fields): `gauge`, `tank`, `valve`, `heater`, `blower`, `pump`, `bar`, `reading`, `indicator`, `toggle`, `setpoint`, `motor`, `mixer`, `compressor`, `heatexchanger`, `filter`, `checkvalve`, `controlvalve`, `sensor`, `silo`, `vessel`, `label`, `rect`, `alarm`, `led`, `slider`, `progress`, `radial`, `sightglass`, `heatpump`, `buffertank`, `hopper`, `agitator`, `inlinepump`, `gascompressor`, `fan`, `drivemotor`, `shutoffvalve`, `modulatingvalve`, `nonreturnvalve`, `strainer`, `radiator`, `plateexchanger`, `textinput` (writable numeric tag).
  - Input kinds: `dropdown` and `segmented` (`options`: up to `options` `{ value, label }` with distinct finite `value`s and a 1–48 character `label`, trimmed; writable numeric tag, or writable boolean tag with values `0` and `1` only), `stepper` (`step`: positive number; writable numeric tag), `recipe` (`confirm`: boolean; no `tag`; lists every project preset).
  - Specialized kinds: `nav` (`target`, `mode`: `page|dialog`), `button` (`action`: `momentary|toggle|write|nav|dialog`, `target`, `writeValue`), `embed` (`target`), `separator` (`orientation`: `horizontal|vertical`), `image` (`src`, `fit`), `clock` (`format`: `24h|12h|datetime`), `alarmlist` (`maxRows`), `table` (`columns`), `barchart` (`bars`: up to `chartBars` `{ tag, label, color }` on numeric tags, `label` up to 48 printable chars and `""` shows the tag label, `color` `""` follows the accent or `#rrggbb`; `max`: `0` for an automatic scale or a positive number; no `tag`), `trend` (`minutes`: `1|5|15|60`), `diagram` (`items`, `pipes`), `pipe` (`points`, `stroke`, `color`, `reverse`, optional `arrows`: saved only while `true`), `component` (`component`, `bindings`), `svg` (`markup`, `fit`, `bindings`), `camera` (`url`, `fit`, `refreshMs`), `custom` (`plugin`, `props`).
  - Project SDK widgets store the plugin id as `kind`, plus `plugin` and `props`. Layouts saved with `kind: "custom"` still load.
  - Packed kinds: `badge` (`face`: `chip`; `props.caption` text, `props.tone`: `ok|warn|alarm`; no `tag`). Other packed cards name one of `chip`, `readout`, `lamp`, `bar` or `button`.

## Sequence program (`program.ts`)

Limits: `name` 1–60 chars, `steps` 1–64, `seconds` / `timeout` 0.5–120 s (0.5 s increments), `repeats` 1–20, `executions` 500, `duration` 600 s. Comparison operators: `>=`, `<=`, `==`, `!=`, `>`, `<` (boolean tags allow `==` and `!=` only).

| Step `kind` | Fields                                                                       |
| ----------- | ---------------------------------------------------------------------------- |
| `write`     | `tag: string` (writable simulator or OPC UA tag), `value: number \| boolean` |
| `wait`      | `seconds: number`                                                            |
| `until`     | `tag`, `op`, `value`, `timeout: number`                                      |
| `jump`      | `tag`, `op`, `value`, `to: number` (1-based step index)                      |
| `repeat`    | `to: number` (earlier 1-based step index), `times: number`                   |

When hosted on a client PC (`simulator: false`), simulator tags are rejected; only OPC UA and Modbus tags are permitted.

## Alarm rules (`alarms.ts`)

Limits: up to `64` rules (`alarmLimit`), `id` matches `/^[\w-]{1,48}$/`, `label` 1–48 chars, `onDelayMs` / `offDelayMs` `0..3_600_000` ms (omitted when 0), `notify` boolean (omitted when `false`).

| Field                | Values                                                                                                                                                          |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `severity`           | `'info' \| 'warning' \| 'critical'`                                                                                                                             |
| `kind` (numeric tag) | `'hihi' \| 'high' \| 'low' \| 'lolo'` with `threshold: number`, `hysteresis: number` (non-negative; threshold and reset point must stay within tag `min..max`). |
| `kind` (boolean tag) | `'state'` with `state: boolean`.                                                                                                                                |

## Virtual tags and event scripts (`virtual.ts`)

Limits (`virtualLimits`): `tags: 64`, `scripts: 32`, `actions: 16` per script, `depth: 3` nested `if` levels, `expression: 300` chars, `message: 120` chars, `delay: 60_000` ms, `interval: 86_400` s, `decimals: 6`.

- **`VirtualTag`**: `{ id, label, unit, type: 'number' | 'boolean', min, max, expression, decimals? }`. `id` must match `/^calc_[A-Za-z0-9_]{1,39}$/`. Evaluated in topological order; cycles are rejected. Always read-only (`writable: false`).
- **`EventScript`**: `{ id, name, enabled, trigger, condition, actions }`.
  - `trigger`: `{ kind: 'change', tag }` | `{ kind: 'rising' | 'falling', expression }` | `{ kind: 'interval', seconds }` | `{ kind: 'schedule', time: 'HH:MM' }`.
  - `action`: `{ kind: 'write', tag, expression }` | `{ kind: 'delay', ms }` | `{ kind: 'log', message }` | `{ kind: 'if', expression, do: Action[], else: Action[] }`.

## Tags shared between projects (`sharedTags.ts`)

- **`shares`** (0–256, optional): `{ tag, with }`, what this project offers. `with` is `"all"` or a list of project IDs. An entry whose tag is removed is dropped.
- **`sharedTags`** (0–64, optional): `{ id, label, unit, type: 'number' | 'boolean', min, max, project, source }`, a read-only copy of tag `source` of another project. `id` must match `/^sh_[A-Za-z0-9_]{1,60}$/`. Not allowed in sequences.

See [Share tags between projects](../guide/server-and-clients.md#share-tags-between-projects).

## Reports (`reports.ts`)

Limits: `16` reports (`reportLimit`), `32` distinct numeric tags per report (`reportTagLimit`), `retention` `1..100` (`retentionLimit`), max range 7 days (`maxRangeMs`).

- **`ReportDef`**: `{ id, name, tags, period, sections, schedule, at, retention }`.
- `period`: `'shift-8h' | 'day' | 'week' | 'custom'` (`custom` requires `schedule: 'none'`).
- `sections`: non-empty subset of `['summary', 'alarms', 'trend', 'activity']`.
- `schedule`: `'none' | 'daily' | 'shift'` (`at`: `HH:MM` local wall-clock time; `shift` runs at `at` and every 8 h).

## Notifications (`notify.ts`)

Stored separately in `settings['notify']` (not inside `Project`):

- `minSeverity`: `'info' | 'warning' | 'critical'`, `onClear`: `boolean`.
- `email`: `{ enabled, host, port (1..65535), security ('none'|'tls'|'starttls'), username, from, to (max 16), password? / passwordSet }`.
- `webhook`: `{ enabled, urls (max 8, http/https, max 2048 chars), template (JSON object/array string, max 4096 chars) }`.

## Runtime records (`records.ts`)

- **`Sample`**: `{ at: number, values: Record<string, number | boolean> }`.
- **`Alarm`**: `{ id, ruleId, tag, severity, label, raisedAt, clearedAt, clearReason, ackBy, ackAt }` where `clearReason` is `'normal' | 'disabled' | 'removed' | 'changed' | 'restart' | 'shelved' | null`.
- **`Shelf`**: `{ ruleId, by, at, until: number | null, reason }`.
- **`Entry`**: `{ at, actor, action, detail }`.

## Minimal valid project example

```json
{
  "name": "Demo tank",
  "layout": {
    "pages": [
      {
        "id": "main",
        "name": "Overview",
        "width": 1280,
        "height": 800,
        "useTemplate": false,
        "layers": [
          { "id": "base", "name": "Base", "tag": "", "locked": false }
        ],
        "widgets": [
          {
            "id": "w1",
            "kind": "reading",
            "label": "Tank level",
            "tag": "level",
            "layer": "base",
            "x": 40,
            "y": 40,
            "w": 200,
            "h": 110
          }
        ]
      }
    ]
  },
  "program": {
    "name": "Quick test",
    "steps": [{ "kind": "wait", "seconds": 1 }]
  },
  "recipes": [{ "name": "Normal", "target": 68, "speed": 70 }],
  "opc": { "endpoint": "opc.tcp://127.0.0.1:4848/uptimehmi", "tags": [] },
  "alarms": [],
  "reports": [],
  "virtualTags": [],
  "scripts": []
}
```

## TypeScript and Python parity

Every validator in `frontend/packages/model/src/*.ts` has a line-for-line twin under `backend/station/` (for example `frontend/packages/model/src/expressions.ts` ↔ `backend/station/core/expressions.py`, `frontend/packages/model/src/virtual.ts` ↔ `backend/station/automation/virtual_tags.py`, `frontend/packages/model/src/svg.ts` ↔ `backend/station/widgets/svg.py`, `frontend/packages/model/src/screens.ts` ↔ `backend/station/widgets/screens.py`). Parity is enforced by shared vector files and mirrored test suites:

- `contracts/vectors/expression-vectors.json` — run by both `frontend/packages/screens/test/expressions.test.ts` and `backend/tests/station/test_virtual_tags.py` / expression tests.
- `contracts/vectors/virtual-vectors.json` — run by both `frontend/packages/model/test/virtual.test.ts` and `backend/tests/station/test_virtual_tags.py`.
- `contracts/vectors/layout-vectors.json` and `theme-vectors.json` — one good example, then what each case changes in it. Run by `layoutContract.test.ts` and `themes.test.ts` in `frontend/packages/model/test/`, and by `test_layout_contract.py` and `test_themes.py` in `backend/tests/station/`; a `vectors` helper next to each set of tests builds the full cases.
- `contracts/vectors/translation-vectors.json` — run by both `frontend/apps/hmi/test/translations.test.ts` and `backend/tests/station/test_translations.py`.
- `frontend/packages/screens/test/screens.test.ts`, `frontend/packages/model/test/reports.test.ts`, `frontend/packages/model/test/shared.test.ts` ↔ `backend/tests/station/test_screens.py`, `test_reports.py`, `test_alarms.py`, `test_opc.py`.
- `frontend/packages/model/test/presets.test.ts` ↔ the preset tests in `backend/tests/station/test_plc_write.py`.

## Related

- [API reference](api.md)
- [Development](development.md)
- [Screen designer guide](../guide/screen-designer.md)
- [Documentation home](../README.md)

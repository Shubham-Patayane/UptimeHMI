# UptimeHMI frontend architecture

```mermaid
flowchart TD
  hmi["apps/hmi: shell and features"] --> screens["screens: widgets, canvas, trends"]
  hmi --> client["station-client"]
  packs["widget-packs/*"] --> sdk["widget-sdk"]
  hmi -. "found by folder" .-> packs
  screens --> sdk
  screens --> client
  sdk --> model["model: types, parsers, rules"]
  client --> model
  contracts["contracts/*.json"] --> model
  contracts --> python["backend/station"]
```

| Part                      | Holds                                                                                                                                         |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/hmi/src/shell`      | Sign-in, rail, routing, view switching                                                                                                        |
| `apps/hmi/src/components` | Small pieces every page shares: `Dialog`, `FormDialog`, `FormButtons`, `ErrorText`, `Empty`, `Splitter` and more, see below. Look here before you write a new one |
| `apps/hmi/src/features/*` | One folder per area: designer, sequences, alarms, datalog, reports, opc, projects, virtual, tags, audit, station                              |
| `packages/screens`        | Everything a page draws, shared by the designer and the operator view: `widgets`, `stage`, `layout`, `plugins`, `trends`                      |
| `packages/station-client` | `api()`, `askServer()` and `useStation()`. The only code that calls the server                                                                |
| `packages/model`          | The project document, its parsers and the expression rules. No React                                                                          |
| `packages/widget-sdk`     | What a widget author imports                                                                                                                  |

## Shared pieces for lists and states

All of these are in `apps/hmi/src/components`. Those with a look of their own import their own stylesheet, so a page only imports the component.

| Piece | Use it for |
| --- | --- |
| `RowTable`, `Row` | A list with one item per row and shared columns. `tone` tints a row, `details` adds a part below its cells |
| `RowToggle` | The name of a row as a button that opens and closes its details |
| `StatusLabel` | A state in words with its coloured dot |
| `TimeBar`, `TimeScale`, `ToneLegend` | What happened over a stretch of time as one bar, the times above it, and the meaning of its colours |
| `EventList` | What happened and when, one line each |
| `MoreMenu`, `ContextMenu` | The ⋯ button with its menu, and a menu at the pointer |
| `useCopy` | Copying text, with a fallback where the browser does not allow it |

Colours come from a tone: `ok`, `warn`, `bad` or `off` (`tones.ts`, `tones.css`). Set `data-tone` on an element and use `--tone` for text and dots and `--tone-fill` for areas. They follow every theme.

`ScreenPicture` in `packages/screens` draws the start page of a project as a small picture.

## Rules

- A package imports only from the layers below it. `apps/hmi/test/boundaries.test.ts` checks this.
- The server decides. The app hides what a person may not do, and the server checks it again.
- `contracts/` is the single source for widget kinds, limits and enums. `pnpm sync` writes the TypeScript copies; never edit `widget-kinds.ts` or `layoutSchema.ts` by hand.
- The order of CSS imports matters. Keep a stylesheet imported by the component that owns it.

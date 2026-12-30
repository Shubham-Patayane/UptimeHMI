import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "vitest";
import {
  defaultLayout,
  defaultStyle,
  parseLayout,
  type Layout,
  type Widget,
} from "@uptimehmi/model/screens.ts";
import {
  parseTranslations,
  screenLanguages,
  screenTranslator,
  translationLimits,
  type Translations,
} from "@uptimehmi/model/translations.ts";
import { languages } from "../src/i18n.ts";
import {
  mergeTranslations,
  parseTranslationCsv,
  screenTexts,
  setTranslation,
  translateWidget,
  translationCsv,
} from "@uptimehmi/screens/layout/translations.ts";
import { builtinValueMaps } from "@uptimehmi/screens/layout/valueMaps.ts";

// backend/tests/test_translations.py reads the same file.
const vectors = JSON.parse(
  readFileSync(
    new URL("../../../../contracts/vectors/translation-vectors.json", import.meta.url),
    "utf8",
  ),
) as {
  valid: Array<{ input: unknown; output: unknown }>;
  invalid: Array<{ input: unknown; error: string }>;
};

const french: Translations = {
  languages: ["fr"],
  texts: { Overview: { fr: "Vue d’ensemble" }, "Tank level": { fr: "Niveau" } },
};

test("screen languages are the app language picker", () => {
  assert.deepEqual(Object.keys(languages), [...screenLanguages]);
});

test("translations match the shared vectors", () => {
  for (const { input, output } of vectors.valid) assert.deepEqual(parseTranslations(input), output);
  for (const { input, error } of vectors.invalid)
    assert.throws(() => parseTranslations(input), { message: error }, JSON.stringify(input));
});

test("limits reject too many entries and over-long text", () => {
  const texts = Object.fromEntries(
    Array.from({ length: translationLimits.entries + 1 }, (_, i) => [`t${i}`, { fr: "x" }]),
  );
  assert.throws(
    () => parseTranslations({ languages: ["fr"], texts }),
    /Use up to 2000 translated texts/,
  );
  assert.throws(
    () => parseTranslations({ languages: ["fr"], texts: { Pump: { fr: "x".repeat(501) } } }),
    /up to 500/,
  );
  assert.ok(
    parseTranslations({ languages: ["fr"], texts: { ["p".repeat(500)]: { fr: "x".repeat(500) } } }),
  );
});

test("layouts without translations parse unchanged and round-trip with them", () => {
  const plain = parseLayout(defaultLayout);
  assert.equal("translations" in plain, false);
  assert.deepEqual(parseLayout(JSON.parse(JSON.stringify(plain))), plain);
  const layout = parseLayout({ ...defaultLayout, translations: french });
  assert.deepEqual(layout.translations, french);
  assert.deepEqual(parseLayout(JSON.parse(JSON.stringify(layout))), layout);
  assert.equal(
    "translations" in parseLayout({ ...defaultLayout, translations: { languages: [], texts: {} } }),
    false,
  );
  assert.equal("translations" in parseLayout({ ...defaultLayout, translations: undefined }), false);
  assert.throws(
    () => parseLayout({ ...defaultLayout, translations: { languages: ["jp"], texts: {} } }),
    /distinct codes/,
  );
});

test("the translator falls back to the source text", () => {
  const tr = screenTranslator(french, "fr");
  assert.equal(tr("Overview"), "Vue d’ensemble");
  assert.equal(tr("Pump"), "Pump");
  assert.equal(tr("constructor"), "constructor");
  assert.equal(screenTranslator(french, "en")("Overview"), "Overview");
  assert.equal(screenTranslator(undefined, "fr")("Overview"), "Overview");
});

const widget = (patch: Partial<Widget> & Record<string, unknown>) =>
  ({
    id: "w",
    kind: "reading",
    label: "Tank level",
    tag: "level",
    layer: "base",
    x: 0,
    y: 0,
    w: 100,
    h: 100,
    style: { ...defaultStyle },
    ...patch,
  }) as Widget;

test("widgets translate every operator-facing text field, including those of newer kinds", () => {
  const tr = screenTranslator(
    {
      languages: ["fr"],
      texts: {
        "Tank level": { fr: "Niveau" },
        Running: { fr: "En marche" },
        Jam: { fr: "Bourrage" },
        Slow: { fr: "Lent" },
      },
    },
    "fr",
  );
  const chart = widget({
    kind: "barchart",
    tag: "",
    bars: [{ tag: "level", label: "Jam", color: "" }],
    max: 0,
    style: { ...defaultStyle, onText: "Running", text: "Running" },
  });
  const out = translateWidget(chart, tr) as Extract<Widget, { kind: "barchart" }>;
  assert.equal(out.label, "Niveau");
  assert.equal(out.bars[0].label, "Bourrage");
  assert.equal(out.style?.onText, "En marche");
  assert.equal(out.style?.text, "Running", "style.text is a colour, not text");
  const dropdown = translateWidget(
    widget({ kind: "dropdown" as never, options: [{ value: 1, label: "Slow" }] }),
    tr,
  );
  assert.deepEqual((dropdown as unknown as { options: unknown }).options, [
    { value: 1, label: "Lent" },
  ]);
  const untouched = widget({ label: "Pump" });
  assert.equal(translateWidget(untouched, tr), untouched, "unchanged widgets keep their identity");
});

test("screenTexts lists page names, widget texts, template, components and value maps once each", () => {
  const layout: Layout = {
    ...defaultLayout,
    pages: [
      {
        ...defaultLayout.pages[0],
        name: "Overview",
        widgets: [
          widget({ label: "Tank level" }),
          widget({
            id: "w2",
            label: "Tank level",
            style: { ...defaultStyle, valueMap: "motor-state" },
          }),
          widget({
            id: "w3",
            kind: "indicator",
            label: "Pump",
            style: { ...defaultStyle, onText: "On duty", offText: "" },
          }),
        ],
      },
    ],
    template: {
      width: 1280,
      height: 800,
      layers: defaultLayout.pages[0].layers,
      widgets: [widget({ id: "t", label: "Header" })],
    },
    components: [
      {
        id: "c",
        name: "Skid",
        width: 100,
        height: 100,
        params: [],
        layers: defaultLayout.pages[0].layers,
        widgets: [widget({ id: "c1", label: "Motor" })],
      },
    ],
  };
  assert.deepEqual(screenTexts(layout, builtinValueMaps), [
    "Overview",
    "Tank level",
    "Stopped",
    "Running",
    "Fault",
    "Starting",
    "Pump",
    "On duty",
    "Header",
    "Motor",
  ]);
});

test("CSV export and import round-trip, with quoting and a BOM", () => {
  const translations: Translations = {
    languages: ["fr", "en"],
    texts: { "Boost, 60 °C": { fr: 'Boost "60 °C"' }, Pump: { fr: "Pompe", en: "Pump" } },
  };
  const sources = ["Boost, 60 °C", "Pump", "Tank"];
  const csv = translationCsv(sources, translations);
  assert.equal(csv.split("\r\n")[0], "source,fr,en");
  assert.equal(csv.split("\r\n")[1], '"Boost, 60 °C","Boost ""60 °C""",');
  const parsed = parseTranslationCsv(`\uFEFF${csv}`, new Set(sources));
  assert.deepEqual(parsed.errors, []);
  assert.deepEqual(mergeTranslations(undefined, parsed), translations);
});

test("CSV import reports bad rows and rejects a bad header", () => {
  const known = new Set(["Pump", "Tank"]);
  const result = parseTranslationCsv(
    "source,fr\nPump,Pompe\nPump,Pompe 2\nValve,Vanne\nTank\n,vide\n\n",
    known,
  );
  assert.deepEqual(result.texts, { Pump: { fr: "Pompe" } });
  assert.deepEqual(result.errors, [
    'Row 3: "Pump" is listed twice',
    'Row 4: "Valve" is not used on any screen',
    "Row 5: expected 2 columns, found 1",
    "Row 6: the source text is empty or too long",
  ]);
  assert.match(
    parseTranslationCsv("text,fr\nPump,Pompe", known).errors[0],
    /first row must be "source"/,
  );
  assert.match(parseTranslationCsv("source,jp\nPump,x", known).errors[0], /language codes/);
  assert.match(parseTranslationCsv("source,fr,fr\nPump,x,y", known).errors[0], /language codes/);
});

test("importing adds languages and an empty cell clears that translation", () => {
  const imported = parseTranslationCsv("source,fr,en\nOverview,,Summary\n", new Set(["Overview"]));
  assert.deepEqual(mergeTranslations(french, imported), {
    languages: ["fr", "en"],
    texts: { Overview: { en: "Summary" }, "Tank level": { fr: "Niveau" } },
  });
  assert.deepEqual(setTranslation(french, "Tank level", "fr", "").texts, {
    Overview: { fr: "Vue d’ensemble" },
  });
});

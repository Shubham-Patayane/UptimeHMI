/** Compile one project widget script. Reads source on stdin, writes JavaScript on stdout.
 * Usage: node scripts/compile-widget.mjs widget.ts
 */
import { readFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const file = process.argv[2] || "widget.ts";
const source = readFileSync(0, "utf8");
const sdk = join(dirname(fileURLToPath(import.meta.url)), "widget-sdk.d.ts");
const options = {
  target: ts.ScriptTarget.ES2022,
  module: ts.ModuleKind.ESNext,
  strict: true,
  skipLibCheck: true,
  noEmitOnError: true,
  jsx: file.endsWith(".tsx") ? ts.JsxEmit.React : ts.JsxEmit.Preserve,
  jsxFactory: "uptime_hmi.h",
  jsxFragmentFactory: "uptime_hmi.Fragment",
};

function report(diagnostics) {
  const text = diagnostics
    .map((item) => {
      const message = ts.flattenDiagnosticMessageText(item.messageText, "\n");
      if (!item.file || item.start == null) return message;
      const { line, character } = item.file.getLineAndCharacterOfPosition(item.start);
      return `${file}:${line + 1}:${character + 1}: ${message}`;
    })
    .join("\n");
  process.stderr.write(text);
}

const host = ts.createCompilerHost(options);
const original = host.readFile.bind(host);
host.readFile = (path) => (basename(path) === file ? source : original(path));
host.fileExists = (path) => basename(path) === file || ts.sys.fileExists(path);
const program = ts.createProgram([sdk, file], options, host);
const diagnostics = ts
  .getPreEmitDiagnostics(program)
  .filter((item) => !item.file || basename(item.file.fileName) === file);
if (diagnostics.length) {
  report(diagnostics);
  process.exit(1);
}

const result = ts.transpileModule(source, {
  fileName: file,
  reportDiagnostics: true,
  compilerOptions: options,
});
const errors = (result.diagnostics ?? []).filter(
  (item) => item.category === ts.DiagnosticCategory.Error,
);
if (errors.length) {
  report(errors);
  process.exit(1);
}
process.stdout.write(result.outputText);

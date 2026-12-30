import { parseTheme, type ThemeFile } from "@uptimehmi/model/themes.ts";
import { FileButton } from "../../components/FileButton.tsx";

type Props = {
  disabled: boolean;
  onImport: (theme: ThemeFile) => void;
  onError: (message: string) => void;
};

/** Reads a theme file from this PC. */
export function ThemeImport({ disabled, onImport, onError }: Props) {
  async function read(file: File) {
    try {
      if (file.size > 20_000) throw new Error("the file is too large");
      onImport(parseTheme(JSON.parse(await file.text())));
    } catch (problem) {
      onError(
        problem instanceof SyntaxError
          ? "Not a theme file: it is not valid JSON."
          : `Not a theme file: ${(problem as Error).message}`,
      );
    }
  }
  return (
    <FileButton
      label="Import theme"
      accept=".json"
      disabled={disabled}
      onFile={(file) => void read(file)}
    />
  );
}

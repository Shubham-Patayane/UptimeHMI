import { useRef } from "react";
import { Upload } from "lucide-react";

/** A button that asks for one file of this PC and hands it over. The same file can be chosen again. */
export function FileButton({
  label,
  accept,
  disabled,
  onFile,
}: {
  label: string;
  /** Endings and media types, as in `<input accept>`. */
  accept: string;
  disabled?: boolean;
  onFile: (file: File) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <button
        type="button"
        className="btn"
        disabled={disabled}
        onClick={() => input.current?.click()}
      >
        <Upload />
        {label}
      </button>
      <input
        ref={input}
        type="file"
        aria-label={label}
        accept={accept}
        disabled={disabled}
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) onFile(file);
        }}
      />
    </>
  );
}

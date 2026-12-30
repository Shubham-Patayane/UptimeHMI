import { limits, type Widget } from "@uptimehmi/model/screens.ts";
import { uploadTypes } from "../imageUpload.ts";
import type { UpdateWidget } from "./scope.ts";

type Props = {
  widget: Extract<Widget, { kind: "image" }>;
  onUpload: (file: File | undefined, widget: Extract<Widget, { kind: "image" }>) => void;
  error: string;
  onChange: UpdateWidget;
};

/** An image from a web address or from a file. */
export function ImageFields({ widget, onUpload, error, onChange }: Props) {
  return (
    <>
      <label>
        Image URL
        <input
          type="url"
          maxLength={limits.imageUrl}
          placeholder="https://… or /plant.png"
          value={widget.src.startsWith("data:") ? "" : widget.src}
          onChange={(e) => onChange({ ...widget, src: e.target.value.trim() }, true)}
        />
      </label>
      {widget.src.startsWith("data:") && (
        <div className="sb-row">
          <small>Embedded image · {Math.ceil((widget.src.length * 3) / 4 / 1024)} KB</small>
          <button onClick={() => onChange({ ...widget, src: "" })}>Clear</button>
        </div>
      )}
      <label>
        Upload file
        <input
          type="file"
          accept={uploadTypes.join(",")}
          onChange={(e) => {
            onUpload(e.target.files?.[0], widget);
            e.target.value = "";
          }}
        />
      </label>
      {error ? (
        <small className="danger">{error}</small>
      ) : (
        <small>PNG, JPEG, SVG or WebP under 150 KB. Place P&amp;ID widgets on top of it.</small>
      )}
    </>
  );
}

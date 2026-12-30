import type { AppTheme } from "@uptimehmi/model/themes.ts";
import { Copy, Download, Pencil, Trash2 } from "lucide-react";
import { saveFile } from "../../download.ts";

type Props = {
  theme: AppTheme;
  editable: boolean;
  /** The project has as many themes as it may have. */
  full: boolean;
  onUse: () => void;
  onEdit: () => void;
  onDuplicate: () => void;
  onRemove: () => void;
};

function downloadTheme({ name, scheme, colors, id }: AppTheme) {
  const text = JSON.stringify({ name, scheme, colors }, null, 2) + "\n";
  saveFile(text, `${id}.json`, "application/json");
}

/** One theme of the project, with its main colours. */
export function ThemeRow({ theme, editable, full, onUse, onEdit, onDuplicate, onRemove }: Props) {
  return (
    <div className="setting">
      <div className="row">
        <span className="theme-chips" aria-hidden="true">
          {(["bg", "panel", "accent", "text", "rail"] as const).map((color) => (
            <i key={color} style={{ background: theme.colors[color] }} />
          ))}
        </span>
        {theme.name}
      </div>
      <div className="row">
        <button className="btn" onClick={onUse}>
          Use
        </button>
        <button className="btn" disabled={!editable} onClick={onEdit}>
          <Pencil />
          Edit
        </button>
        <button
          className="btn"
          disabled={!editable || full}
          aria-label={`Duplicate ${theme.name}`}
          title="Duplicate"
          onClick={onDuplicate}
        >
          <Copy />
        </button>
        <button
          className="btn"
          aria-label={`Export ${theme.name}`}
          title="Export"
          onClick={() => downloadTheme(theme)}
        >
          <Download />
        </button>
        <button
          className="btn danger"
          disabled={!editable}
          aria-label={`Remove ${theme.name}`}
          title="Remove"
          onClick={() => {
            if (confirm(`Remove ${theme.name}? Panels using it go back to Light.`)) onRemove();
          }}
        >
          <Trash2 />
        </button>
      </div>
    </div>
  );
}

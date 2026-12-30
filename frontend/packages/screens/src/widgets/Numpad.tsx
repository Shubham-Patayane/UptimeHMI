import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Delete, X } from "lucide-react";
import {
  applyNumpadKey,
  numpadKeyFromKeyboard,
  validateNumpadValue,
  type NumpadKey,
} from "./numpadLogic.ts";
import "../css/numpad.css";

type NumpadProps = {
  open: boolean;
  label: string;
  unit: string;
  currentValue?: number;
  min: number;
  max: number;
  onApply: (value: number) => void;
  onClose: () => void;
};

const GRID: NumpadKey[] = ["7", "8", "9", "4", "5", "6", "1", "2", "3", "±", "0", "."];

export function Numpad(props: NumpadProps) {
  // Mounting only while open gives every opening a fresh, empty entry.
  return props.open ? <NumpadDialog {...props} /> : null;
}

function NumpadDialog({ label, unit, currentValue, min, max, onApply, onClose }: NumpadProps) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const [entry, setEntry] = useState("");
  const check = validateNumpadValue(entry, min, max);
  const suffix = unit ? ` ${unit}` : "";

  const press = (key: NumpadKey) => setEntry((current) => applyNumpadKey(current, key));
  const apply = () => {
    if (check.ok) onApply(check.value);
  };

  const keyHandler = useRef<(e: KeyboardEvent) => void>(() => {});
  keyHandler.current = (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === "Escape") onClose();
    else if (e.key === "Enter") apply();
    else {
      const key = numpadKeyFromKeyboard(e.key);
      if (!key) return;
      press(key);
    }
    e.preventDefault();
  };

  useEffect(() => {
    dialogRef.current?.focus();
    const onKey = (e: KeyboardEvent) => keyHandler.current(e);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  return createPortal(
    <div
      className="sb-numpad-backdrop"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        className="sb-numpad"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
      >
        <header className="sb-numpad-head">
          <div className="sb-numpad-title">
            <strong id={titleId}>{label}</strong>
            <small>Current: {currentValue === undefined ? "—" : `${currentValue}${suffix}`}</small>
            <small>
              Range: {min} – {max}
              {suffix}
            </small>
          </div>
          <button
            type="button"
            className="sb-numpad-close"
            aria-label="Close"
            title="Close (Esc)"
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </header>
        <output
          className="sb-numpad-display"
          data-invalid={entry !== "" && !check.ok}
          aria-live="polite"
        >
          <span className={entry ? undefined : "sb-numpad-placeholder"}>
            {entry || (currentValue ?? "0")}
          </span>
          {unit && <small>{unit}</small>}
        </output>
        <p className="sb-numpad-error" role="alert">
          {entry !== "" && !check.ok ? check.reason : ""}
        </p>
        <div className="sb-numpad-keys">
          {GRID.map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => press(key)}
              aria-label={key === "±" ? "Toggle sign" : key === "." ? "Decimal point" : undefined}
            >
              {key}
            </button>
          ))}
          <button
            type="button"
            className="sb-numpad-aux"
            aria-label="Backspace"
            onClick={() => press("⌫")}
          >
            <Delete size={22} />
          </button>
          <button type="button" className="sb-numpad-aux" onClick={() => press("C")}>
            Clear
          </button>
          <button type="button" className="sb-numpad-aux" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="sb-numpad-apply" disabled={!check.ok} onClick={apply}>
            Apply
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

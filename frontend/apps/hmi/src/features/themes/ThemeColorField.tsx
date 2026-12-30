type Props = { label: string; value: string; onChange: (value: string) => void };

/** One colour, picked or typed as a code. */
export function ThemeColorField({ label, value, onChange }: Props) {
  return (
    <div className="theme-color">
      <input
        type="color"
        aria-label={`${label} colour`}
        value={/^#[0-9a-f]{6}$/i.test(value) ? value : "#000000"}
        onChange={(e) => onChange(e.target.value)}
      />
      <span>{label}</span>
      <input
        aria-label={`${label} colour code`}
        value={value}
        required
        maxLength={7}
        pattern="#[0-9a-fA-F]{6}"
        title="A colour such as #1f8fb0"
        spellCheck={false}
        onChange={(e) => onChange(e.target.value.trim())}
      />
    </div>
  );
}

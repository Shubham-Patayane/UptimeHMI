import "./searchBox.css";

type Props = {
  /** What the field looks for, such as "Find a tag". Also its name for screen readers. */
  label: string;
  value: string;
  onChange: (text: string) => void;
};

/** A field that narrows the list below it while you type. */
export function SearchBox({ label, value, onChange }: Props) {
  return (
    <input
      type="search"
      className="search-box"
      placeholder={label}
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}

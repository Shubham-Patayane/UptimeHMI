import { limits, type CustomProp } from "@uptimehmi/model/screens.ts";

/** A field that fits the type of the value. */
export function PropField({
  name,
  value,
  onChange,
}: {
  name: string;
  value: CustomProp;
  onChange: (next: CustomProp, typing?: boolean) => void;
}) {
  if (typeof value === "boolean") {
    return (
      <label className="sb-check">
        <input type="checkbox" checked={value} onChange={(e) => onChange(e.target.checked)} />
        {name}
      </label>
    );
  }
  if (typeof value === "number") {
    return (
      <label>
        {name}
        <input
          type="number"
          step="any"
          value={value}
          onChange={(e) => {
            const next = Number(e.target.value);
            if (e.target.value !== "" && Number.isFinite(next)) onChange(next, true);
          }}
        />
      </label>
    );
  }
  return (
    <label>
      {name}
      <input
        value={value}
        maxLength={limits.customText}
        onChange={(e) => onChange(e.target.value, true)}
      />
    </label>
  );
}

type Props = {
  size: { width: number; height: number };
  onChange: (width: number, height: number) => void;
};

/** Width and height of the page, component or template being edited. */
export function SizeFields({ size, onChange }: Props) {
  return (
    <div className="sb-box">
      <label>
        Width
        <input
          type="number"
          step={10}
          value={size.width}
          onChange={(e) => onChange(Number(e.target.value), size.height)}
        />
      </label>
      <label>
        Height
        <input
          type="number"
          step={10}
          value={size.height}
          onChange={(e) => onChange(size.width, Number(e.target.value))}
        />
      </label>
    </div>
  );
}

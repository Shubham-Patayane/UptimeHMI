import { maxDecimals } from "@uptimehmi/model/opc.ts";

/** How many decimals a tag shows; empty leaves it to the value. */
export function DecimalsField({ value }: { value?: number }) {
  return (
    <label>
      Decimals
      <select name="decimals" defaultValue={value ?? ""}>
        <option value="">Automatic</option>
        {Array.from({ length: maxDecimals + 1 }, (_, i) => (
          <option key={i} value={i}>
            {i}
          </option>
        ))}
      </select>
    </label>
  );
}

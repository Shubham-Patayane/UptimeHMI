import { plcName } from "@uptimehmi/model/opc.ts";

type Props = {
  value: string;
  change: (value: string) => void;
  /** Allowed addresses the project does not use yet. */
  free: string[];
  /** May enter an address that is not allowed yet. */
  canDecide: boolean;
  disabled?: boolean;
};

/** An administrator types any address; everybody else chooses an allowed one. */
export function AddressField({ value, change, free, canDecide, disabled }: Props) {
  if (!canDecide)
    return (
      <label>
        Address
        <select value={value} disabled={disabled} onChange={(e) => change(e.target.value)}>
          {free.map((url) => (
            <option key={url} value={url}>
              {plcName(url)}
            </option>
          ))}
        </select>
      </label>
    );
  return (
    <label>
      Address
      <input
        className="mono"
        list="plc-free-addresses"
        value={value}
        required
        disabled={disabled}
        maxLength={256}
        placeholder="192.168.0.10 or opc.tcp://192.168.0.10:4840"
        onChange={(e) => change(e.target.value)}
      />
      <datalist id="plc-free-addresses">
        {free.map((url) => (
          <option key={url} value={url} />
        ))}
      </datalist>
    </label>
  );
}

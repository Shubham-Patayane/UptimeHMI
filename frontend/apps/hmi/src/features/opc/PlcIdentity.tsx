import { useState } from "react";
import { Save } from "lucide-react";
import { plcNameLimit } from "@uptimehmi/model/opc.ts";
import { AddressField } from "./AddressField.tsx";
import { fullAddress } from "./accessRequest.ts";

type Props = {
  name: string;
  url: string;
  free: string[];
  canDecide: boolean;
  busy: boolean;
  /** The address stays while the project is connected through this PLC. */
  fixed: boolean;
  save: (name: string, address: string) => void;
};

/** What people call a PLC, and where it is. */
export function PlcIdentity({ name, url, free, canDecide, busy, fixed, save }: Props) {
  const [title, setTitle] = useState(name);
  const [address, setAddress] = useState(url);
  const changed = title.trim() !== name || fullAddress(address) !== url;
  return (
    <form
      aria-label="Name and address"
      onSubmit={(e) => {
        e.preventDefault();
        save(title, address);
      }}
    >
      <div className="ua-pair">
        <label>
          Name
          <input
            value={title}
            maxLength={plcNameLimit}
            placeholder="Boiler house"
            onChange={(e) => setTitle(e.target.value)}
          />
        </label>
        <AddressField
          value={address}
          change={setAddress}
          free={[url, ...free]}
          canDecide={canDecide}
          disabled={fixed}
        />
      </div>
      {fixed && <small>Disconnect to change the address of the first PLC.</small>}
      <div className="row">
        <button className="btn" disabled={busy || !changed || !address.trim()}>
          <Save />
          Save name and address
        </button>
      </div>
    </form>
  );
}

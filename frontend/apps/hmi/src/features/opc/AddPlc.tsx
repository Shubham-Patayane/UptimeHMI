import { useState } from "react";
import { Plus } from "lucide-react";
import { plcNameLimit } from "@uptimehmi/model/opc.ts";
import { FormButtons } from "../../components/FormButtons.tsx";
import { AddressField } from "./AddressField.tsx";

type Props = {
  free: string[];
  canDecide: boolean;
  busy: boolean;
  /** Answers whether the PLC was added. */
  add: (address: string, name: string) => Promise<boolean>;
};

/** Adds a PLC to the project: what people call it, and where it is. */
export function AddPlc({ free, canDecide, busy, add }: Props) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [typed, setTyped] = useState("");
  const address = canDecide || free.includes(typed) ? typed : (free[0] ?? "");
  if (!canDecide && !free.length)
    return <small>To read another PLC too, an administrator first allows its address.</small>;
  if (!open)
    return (
      <div className="row">
        <button type="button" className="btn" disabled={busy} onClick={() => setOpen(true)}>
          <Plus />
          Add PLC
        </button>
      </div>
    );
  const close = () => {
    setOpen(false);
    setName("");
    setTyped("");
  };
  return (
    <form
      className="plc-form"
      aria-label="Add a PLC"
      onSubmit={async (e) => {
        e.preventDefault();
        if (await add(address, name)) close();
      }}
    >
      <div className="ua-pair">
        <label>
          Name
          <input
            value={name}
            maxLength={plcNameLimit}
            placeholder="Boiler house"
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <AddressField value={address} change={setTyped} free={free} canDecide={canDecide} />
      </div>
      <FormButtons
        submit="Add to this project"
        icon={Plus}
        disabled={busy || !address.trim()}
        onCancel={close}
      />
    </form>
  );
}

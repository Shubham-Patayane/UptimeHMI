import { useState, type ComponentProps } from "react";
import { CardHead } from "../../components/CardHead.tsx";
import { Cable } from "lucide-react";
import type { ModbusSource } from "@uptimehmi/model/modbus.ts";
import type { ModbusStatus } from "@uptimehmi/model/protocol.ts";
import type { Share, SharedTag } from "@uptimehmi/model/sharedTags.ts";
import { sharedSignals } from "@uptimehmi/model/sharedTags.ts";
import { tags as simulated, type Tag } from "@uptimehmi/model/tags.ts";
import { SharedTags } from "../shared/SharedTags.tsx";
import { Modbus } from "./Modbus.tsx";
import { Opc } from "./Opc.tsx";

type Origin = "opc" | "modbus" | "projects";
type Props = Omit<ComponentProps<typeof Opc>, "others"> & {
  modbus?: ModbusSource;
  modbusStatus?: ModbusStatus;
  calc: Tag[];
  /** Tags taken from other projects of the server, and the ones this project offers. */
  sharedTags?: SharedTag[];
  shares?: Share[];
};

const states: Record<string, string> = {
  off: "not connected",
  connecting: "connecting",
  online: "connected",
  retrying: "no connection, retrying",
};
const hints: Record<Origin, string> = {
  opc: "For PLCs with an OPC UA server. You can browse its variables, and the connection is encrypted. One project can read several PLCs.",
  modbus:
    "For simpler PLCs, drives, meters and sensors. You enter each register address from the device's manual, for up to 32 devices. One project can use several of these at once.",
  projects:
    "Tags that the projects of this server share with each other. A project can read a shared tag, but never writes another project's PLC.",
};
const counted = (count: number) => `${count} tag${count === 1 ? "" : "s"}`;
const summary = (count: number, state = "off") =>
  count || state !== "off" ? `${counted(count)}, ${states[state] ?? state}` : "not used";

/** Where this project gets its tags: over OPC UA, over Modbus and from other projects. */
export function PlcConnection(props: Props) {
  const { modbus, modbusStatus, calc, sharedTags = [], shares = [], ...opc } = props;
  const [origin, setOrigin] = useState<Origin>(
    modbus?.tags.length && !opc.source.tags.length ? "modbus" : "opc",
  );
  const elsewhere = [...sharedSignals(sharedTags), ...calc];
  const modbusTags = modbus?.tags ?? [];
  return (
    <div className="ua stack">
      <section className="card">
        <CardHead icon={Cable} title="Where do this project's tags come from?" />
        <div className="file plc-choice">
          <label>
            Connection
            <select value={origin} onChange={(e) => setOrigin(e.target.value as Origin)}>
              <option value="opc">
                OPC UA ({summary(opc.source.tags.length, opc.status?.state)})
              </option>
              <option value="modbus">
                Modbus TCP ({summary(modbusTags.length, modbusStatus?.state)})
              </option>
              {opc.managed && (
                <option value="projects">
                  Other projects (
                  {sharedTags.length || shares.length
                    ? `${counted(sharedTags.length)} used, ${shares.length} shared`
                    : "not used"}
                  )
                </option>
              )}
            </select>
          </label>
          <small>{hints[origin]}</small>
        </div>
      </section>
      {origin === "opc" && <Opc {...opc} others={[...modbusTags, ...elsewhere]} />}
      {origin === "projects" && opc.managed && (
        <SharedTags
          project={opc.managed}
          taken={sharedTags}
          shares={shares}
          own={[...simulated, ...opc.source.tags, ...modbusTags, ...calc]}
          online={opc.online}
          values={opc.values}
          quality={opc.quality}
          save={opc.save}
        />
      )}
      {origin === "modbus" && (
        <Modbus
          source={modbus}
          status={modbusStatus}
          at={opc.at}
          online={opc.online}
          values={opc.values}
          quality={opc.quality}
          layout={opc.layout}
          program={opc.program}
          save={opc.save}
          openPage={opc.openPage}
        />
      )}
    </div>
  );
}

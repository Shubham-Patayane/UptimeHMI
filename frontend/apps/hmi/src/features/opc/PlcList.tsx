import { Fragment, useState } from "react";
import {
  demoEndpoint,
  extraEndpointLimit,
  sourceEndpoints,
  type Source,
  type UaStatus,
} from "@uptimehmi/model/opc.ts";
import { RowTable } from "../../components/RowTable.tsx";
import { AddPlc } from "./AddPlc.tsx";
import { PlcRow } from "./PlcRow.tsx";
import { PlcSettings } from "./PlcSettings.tsx";
import { fullAddress } from "./accessRequest.ts";
import { addPlc, movePlc, namePlc, removePlc } from "./plcs.ts";
import type { PlcAccessState } from "./usePlcAccess.ts";
import "./plcList.css";

type Props = {
  source: Source;
  status?: UaStatus;
  /** The addresses this project may connect to, once they were read. */
  approved?: string[];
  security?: PlcAccessState;
  canDecide: boolean;
  busy: boolean;
  /** The project is connected or trying to. */
  active: boolean;
  /** Publishes changed settings; answers whether that worked. */
  change: (next: Source) => Promise<boolean>;
};

const columns = ["PLC", "State", "Certificate", "Sign-in", "Tags", ""];

/** All PLCs of the project, each with its own settings, and a way to add one. */
export function PlcList(props: Props) {
  const { source, status, approved, security, canDecide, busy, active, change } = props;
  const [open, setOpen] = useState("");
  const plcs = sourceEndpoints(source);
  const free = (approved ?? []).filter((url) => !plcs.includes(url));

  /** An administrator who names an address allows it at the same time. */
  async function allow(url: string) {
    if (!security || !canDecide || approved?.includes(url)) return true;
    return security.decide({ action: "approve", url });
  }

  async function add(typed: string, name: string) {
    const url = fullAddress(typed);
    if (plcs.includes(url)) return change(addPlc(source, url, name));
    // A new project points at the simulated PLC. The first real one takes its place.
    const unused = source.endpoint === demoEndpoint && plcs.length === 1 && !source.tags.length;
    const done = (await allow(url)) && (await change(addPlc(source, url, name, unused && !active)));
    if (done) setOpen(url);
    return done;
  }

  async function save(url: string, name: string, typed: string) {
    const to = fullAddress(typed);
    const named = namePlc(source, url, name);
    if (to === url) return void change(named);
    const ask =
      "Read the tags of this PLC from the new address? Check that it has the same variables. Screens, presets, alarms and history stay as they are.";
    if (!confirm(ask) || !(await allow(to))) return;
    if (await change(movePlc(named, url, to))) setOpen(to);
  }

  return (
    <div className="plc-list">
      <h4>PLCs of this project · {plcs.length}</h4>
      <RowTable className="plc-rows" columns={columns}>
        {plcs.map((url) => {
          const allowed = approved?.includes(url);
          return (
            <Fragment key={url}>
              <PlcRow
                source={source}
                url={url}
                status={status}
                allowed={allowed}
                access={security?.access?.addresses.find((item) => item.url === url)}
                open={open === url}
                toggle={() => setOpen(open === url ? "" : url)}
              />
              {open === url && (
                <PlcSettings
                  source={source}
                  url={url}
                  allowed={allowed}
                  security={security}
                  free={free}
                  canDecide={canDecide}
                  busy={busy}
                  active={active}
                  save={(name, address) => void save(url, name, address)}
                  remove={() => void change(removePlc(source, url))}
                />
              )}
            </Fragment>
          );
        })}
      </RowTable>
      {plcs.length <= extraEndpointLimit ? (
        <AddPlc free={free} canDecide={canDecide && !!security} busy={busy} add={add} />
      ) : (
        <small>A project reads up to {extraEndpointLimit + 1} PLCs over OPC UA.</small>
      )}
    </div>
  );
}

import type { ComponentProps } from "react";
import type {
  TakeoverAction,
  TakeoverSettings,
  TakeoverStatus,
} from "@uptimehmi/model/takeover.ts";
import { MainPc } from "./MainPc.tsx";
import { useSequenceHost } from "./hosts.ts";
import { StandIn } from "./StandIn.tsx";
import { TakeoverSettingsCard } from "./TakeoverCard.tsx";
import { Sequences } from "./Sequences.tsx";

type Props = Omit<
  ComponentProps<typeof Sequences>,
  "simulator" | "canStart" | "canStop" | "host"
> & {
  /** Projects-server project ID; a standalone station always runs its own sequences. */
  project: string | undefined;
  visible: boolean;
  online: boolean;
  operator: boolean;
  takeover: TakeoverSettings | undefined;
  standIn: TakeoverStatus | undefined;
  saveTakeover: (takeover: TakeoverSettings | undefined) => Promise<void>;
  decide: (action: TakeoverAction) => Promise<void>;
};

/** The Sequences page, routed to whichever machine hosts this project's sequences. */
export function SequencePage({
  project,
  visible,
  online,
  operator,
  run,
  onStart,
  onStop,
  takeover,
  standIn,
  saveTakeover,
  decide,
  ...rest
}: Props) {
  const host = useSequenceHost(visible ? project : undefined, operator);
  const { here, remote } = host;
  const onPc = !!project && remote;
  const standingIn = onPc && online && standIn?.holding ? standIn : undefined;

  /** Who runs the sequences now, whether they may be started here, and how. */
  function controls() {
    if (!onPc)
      return { run, canStart: online && operator, canStop: online && operator, onStart, onStop };
    if (standingIn)
      return { run, canStart: operator && !standingIn.offer, canStop: operator, onStart, onStop };
    return {
      run: host.run ?? run,
      canStart: operator && !!here?.assigned && here.host && here.paired && !here.problem,
      canStop: operator && (host.onThisPc || !!host.status?.online),
      onStart: host.start,
      onStop: host.stop,
    };
  }

  return (
    <Sequences
      {...rest}
      {...controls()}
      simulator={!onPc}
      host={
        project && (
          <>
            {standingIn && (
              <StandIn
                pc={host.status?.hostName || "The client PC"}
                status={standingIn}
                operator={operator}
                decide={decide}
              />
            )}
            <MainPc host={host} canEdit={rest.canEdit && online} replaced={!!standingIn} />
            {onPc && rest.canEdit && online && (
              <TakeoverSettingsCard saved={takeover} mappings={rest.mappings} save={saveTakeover} />
            )}
          </>
        )
      }
    />
  );
}

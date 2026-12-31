import { useEffect } from "react";
import { stamp } from "@uptimehmi/model/time.ts";
import { api } from "@uptimehmi/station-client/connection.ts";
import { ErrorText } from "../../components/ErrorText.tsx";
import { PageTitle, type PageName } from "../../components/PageTitle.tsx";
import { useServerData } from "./useServerData.ts";

type Ping = {
  enabled: boolean;
  /** False when `UPTIME_HMI_USAGE_PING=0` keeps it off. */
  available: boolean;
  /** When the last ping arrived. */
  sentAt: number | null;
  next: { id: string; version: string; days: { day: string; minutes: number }[] } | null;
};

/** What the server reports about itself, word for word, and the switch to turn that off. */
export function UsagePing({ title, text, expire }: PageName & { expire: () => void }) {
  const { data: ping, error, busy, run } = useServerData<Ping>(expire);
  useEffect(() => void run(api<Ping>("usage-ping")), [run]);

  return (
    <>
      <PageTitle title={title} text={text} />
      <section className="card users-panel text-panel" aria-label={title}>
        <p>
          When it starts and every 2 hours, this server sends its version and how many minutes it
          ran each day, under a random ID. That shows us how many servers run UptimeHMI and which
          versions they use. It sends nothing about your projects, PLCs, users or names.
        </p>
        <p>
          Without internet the minutes are kept here and sent later. Turning this off deletes the ID
          and everything that was not sent yet.
        </p>
        {ping && (
          <>
            <b role="status">{ping.enabled ? "The usage ping is on" : "The usage ping is off"}</b>
            {ping.next && (
              <>
                <small>
                  {ping.sentAt === null
                    ? "Nothing was sent yet."
                    : `Last sent on ${stamp(ping.sentAt)}.`}{" "}
                  The next ping sends exactly this:
                </small>
                <pre tabIndex={0} role="region" aria-label="Next ping">
                  {JSON.stringify(ping.next, null, 2)}
                </pre>
              </>
            )}
            {ping.available ? (
              <button
                className="btn"
                disabled={busy}
                onClick={() => void run(api<Ping>("usage-ping", { enabled: !ping.enabled }))}
              >
                {ping.enabled ? "Turn off" : "Turn on"}
              </button>
            ) : (
              <small>The setting UPTIME_HMI_USAGE_PING=0 of this server keeps it off.</small>
            )}
          </>
        )}
        <ErrorText as="div">{error}</ErrorText>
      </section>
    </>
  );
}

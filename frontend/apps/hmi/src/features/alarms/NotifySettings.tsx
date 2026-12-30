import { useEffect, useState } from "react";
import { ChevronDown, ChevronUp, Send } from "lucide-react";
import type { NotifyResult, NotifySettings as Settings } from "@uptimehmi/model/notify.ts";
import { api } from "@uptimehmi/station-client/connection.ts";
import { CardHead } from "../../components/CardHead.tsx";
import { Empty } from "../../components/Empty.tsx";
import { ErrorText } from "../../components/ErrorText.tsx";
import { NotifyForm } from "./NotifyForm.tsx";

const onOff = (on: boolean) => (on ? "on" : "off");

/** Email and webhook messages for alarms. The form stays folded away until somebody needs it. */
export function NotifySettings({ online }: { online: boolean }) {
  const [settings, setSettings] = useState<Settings>();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    api<Settings>("notify")
      .then(setSettings)
      .catch((err) => setError((err as Error).message));
  }, []);

  async function run(work: () => Promise<void>) {
    setError("");
    setStatus("");
    setBusy(true);
    try {
      await work();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function test() {
    const results = await api<NotifyResult[]>("notify/test", {});
    setStatus(results.map((r) => `${r.target}: ${r.error ?? "sent"}`).join(" · "));
  }

  return (
    <section className="card alarms">
      <CardHead icon={Send} title="Notifications">
        {settings && (
          <>
            <small>
              Email {onOff(settings.email.enabled)} · Webhooks {onOff(settings.webhook.enabled)}
            </small>
            <button className="btn" aria-expanded={open} onClick={() => setOpen(!open)}>
              {open ? <ChevronUp /> : <ChevronDown />}
              {open ? "Close settings" : "Change settings"}
            </button>
          </>
        )}
      </CardHead>
      {!settings ? (
        <Empty>{error || "Loading notification settings…"}</Empty>
      ) : (
        open && (
          <NotifyForm
            key={JSON.stringify(settings)}
            settings={settings}
            disabled={busy || !online}
            save={(read) =>
              void run(async () => {
                setSettings(await api<Settings>("notify", read()));
                setStatus("Notification settings saved");
              })
            }
            test={() => void run(test)}
          >
            <ErrorText>{error}</ErrorText>
            {status && <span role="status">{status}</span>}
          </NotifyForm>
        )
      )}
    </section>
  );
}

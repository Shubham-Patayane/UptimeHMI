import { Save, Send } from "lucide-react";
import { severities, type Severity } from "@uptimehmi/model/alarms.ts";
import {
  parseNotifySettings,
  type NotifySettings as Settings,
  type Security,
} from "@uptimehmi/model/notify.ts";
import type { ReactNode } from "react";

const list = (value: FormDataEntryValue | null) =>
  String(value ?? "")
    .split(/[\n,;]+/)
    .map((item) => item.trim())
    .filter(Boolean);

function read(form: HTMLFormElement) {
  const data = new FormData(form);
  const password = String(data.get("password") ?? "");
  return parseNotifySettings({
    minSeverity: data.get("minSeverity") as Severity,
    onClear: data.has("onClear"),
    email: {
      enabled: data.has("emailEnabled"),
      host: String(data.get("host")),
      port: Number(data.get("port")),
      security: data.get("security") as Security,
      username: String(data.get("username")),
      from: String(data.get("from")),
      to: list(data.get("to")),
      ...(data.has("clearPassword") ? { password: "" } : password ? { password } : {}),
    },
    webhook: {
      enabled: data.has("webhookEnabled"),
      urls: list(data.get("urls")),
      template: String(data.get("template")),
    },
  });
}

type Props = {
  settings: Settings;
  disabled: boolean;
  /** Gets a function, so a wrong entry is reported like a failed save. */
  save: (read: () => ReturnType<typeof parseNotifySettings>) => void;
  test: () => void;
  /** What the last save or test said. */
  children: ReactNode;
};

/** Where alarm messages go: the mail server, the recipients and the webhooks. */
export function NotifyForm({ settings, disabled, save, test, children }: Props) {
  return (
    <form
      className="file card-form alarm-form"
      onSubmit={(e) => {
        e.preventDefault();
        const form = e.currentTarget;
        save(() => read(form));
      }}
    >
      <fieldset disabled={disabled} className="alarm-editor stack">
        <small>
          Sent for rules marked Notify. Only an admin can change this. Passwords stay on the
          station.
        </small>
        <div className="alarm-fields">
          <label>
            Minimum severity
            <select name="minSeverity" defaultValue={settings.minSeverity}>
              {severities.map((s) => (
                <option key={s} value={s}>
                  {s[0].toUpperCase() + s.slice(1)}
                </option>
              ))}
            </select>
          </label>
          <label className="alarm-enable">
            <input type="checkbox" name="onClear" defaultChecked={settings.onClear} /> Also notify
            when alarms clear
          </label>
        </div>
        <h3>
          <label className="alarm-enable">
            <input type="checkbox" name="emailEnabled" defaultChecked={settings.email.enabled} />{" "}
            Email (SMTP)
          </label>
        </h3>
        <div className="alarm-fields">
          <label>
            SMTP host
            <input name="host" defaultValue={settings.email.host} maxLength={253} />
          </label>
          <label>
            Port
            <input
              name="port"
              type="number"
              min={1}
              max={65535}
              required
              defaultValue={settings.email.port}
            />
          </label>
          <label>
            Security
            <select name="security" defaultValue={settings.email.security}>
              <option value="starttls">STARTTLS</option>
              <option value="tls">TLS</option>
              <option value="none">None</option>
            </select>
          </label>
          <label>
            Username
            <input name="username" defaultValue={settings.email.username} autoComplete="off" />
          </label>
          <label>
            Password
            <input
              name="password"
              type="password"
              autoComplete="new-password"
              placeholder={settings.email.passwordSet ? "Stored · leave blank to keep" : "Not set"}
            />
          </label>
          <label>
            From
            <input name="from" type="email" defaultValue={settings.email.from} />
          </label>
        </div>
        {settings.email.passwordSet && (
          <label className="alarm-enable">
            <input type="checkbox" name="clearPassword" /> Remove stored password
          </label>
        )}
        <label>
          Recipients (one per line)
          <textarea name="to" rows={3} defaultValue={settings.email.to.join("\n")} />
        </label>
        <h3>
          <label className="alarm-enable">
            <input
              type="checkbox"
              name="webhookEnabled"
              defaultChecked={settings.webhook.enabled}
            />{" "}
            Webhooks (Teams, Slack, JSON)
          </label>
        </h3>
        <label>
          Webhook URLs (one per line)
          <textarea name="urls" rows={3} defaultValue={settings.webhook.urls.join("\n")} />
        </label>
        <label>
          JSON template (optional)
          <textarea
            name="template"
            rows={4}
            className="mono"
            defaultValue={settings.webhook.template}
            placeholder={
              '{"text": "{{text}}"}  ·  {{event}} {{label}} {{severity}} {{tag}} {{value}} {{project}} {{at}}'
            }
          />
        </label>
        {children}
        <div className="row">
          <button className="btn primary">
            <Save />
            Save settings
          </button>
          <button className="btn" type="button" onClick={test}>
            <Send />
            Send test notification
          </button>
        </div>
      </fieldset>
    </form>
  );
}

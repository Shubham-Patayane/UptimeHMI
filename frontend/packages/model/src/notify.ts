import { severities, type Severity } from "./alarms.ts";

export const recipientLimit = 16;
export const webhookLimit = 8;
export const securityModes = ["none", "tls", "starttls"] as const;
export type Security = (typeof securityModes)[number];
/** As the station returns them: the SMTP password never leaves the server, only whether one is stored. */
export type NotifySettings = {
  minSeverity: Severity;
  onClear: boolean;
  email: {
    enabled: boolean;
    host: string;
    port: number;
    security: Security;
    username: string;
    from: string;
    to: string[];
    passwordSet: boolean;
  };
  webhook: {
    enabled: boolean;
    urls: string[];
    template: string;
  };
};
/** Sent to save. An omitted `password` keeps the stored one. */
export type NotifyInput = Omit<NotifySettings, "email"> & {
  email: Omit<NotifySettings["email"], "passwordSet"> & {
    password?: string;
  };
};
export type NotifyResult = { target: string; error: string | null };

const addressMarks = '<> ,;"';

function text(value: unknown, limit: number, message: string) {
  if (typeof value !== "string" || value.length > limit || /\p{Cc}/u.test(value)) {
    throw new Error(message);
  }
  return value.trim();
}

function isAddress(value: string) {
  const parts = value.split("@");
  if (parts.length !== 2) {
    return false;
  }
  const [local, domain] = parts;
  if (!local || !domain.slice(1, -1).includes(".")) {
    return false;
  }
  return ![...value].some((ch) => ch.trim() === "" || addressMarks.includes(ch));
}

function isWebhookUrl(value: string) {
  if (!value.startsWith("http://") && !value.startsWith("https://")) {
    return false;
  }
  const rest = value.startsWith("https://") ? value.slice(8) : value.slice(7);
  if (!rest || "/?#@".includes(rest[0])) {
    return false;
  }
  return ![...value].some((ch) => ch.trim() === "");
}

function email(value: unknown) {
  const parsed = text(value, 254, "Enter valid email addresses");
  if (!isAddress(parsed)) {
    throw new Error("Enter valid email addresses");
  }
  return parsed;
}

function flag(value: unknown) {
  if (typeof value !== "boolean") {
    throw new Error("Invalid notification setting");
  }
  return value;
}

/** The panel's copy of the station's `notify.parse_settings`; the station revalidates. */
export function parseNotifySettings(input: NotifyInput): NotifyInput {
  const { email: mail, webhook } = input ?? {};
  if (!mail || typeof mail !== "object" || !webhook || typeof webhook !== "object") {
    throw new Error("Expected email and webhook settings");
  }
  if (!severities.includes(input.minSeverity)) {
    throw new Error("Choose a minimum severity");
  }
  const enabled = flag(mail.enabled);
  const host = text(mail.host, 253, "Enter an SMTP host name");
  if (
    !Number.isInteger(mail.port) ||
    mail.port < 1 ||
    mail.port > 65535 ||
    !securityModes.includes(mail.security)
  ) {
    throw new Error("Enter an SMTP port from 1 to 65535 and a security mode");
  }
  if (!Array.isArray(mail.to) || mail.to.length > recipientLimit) {
    throw new Error(`Use up to ${recipientLimit} email recipients`);
  }
  if (
    mail.password !== undefined &&
    (typeof mail.password !== "string" || mail.password.length > 256)
  ) {
    throw new Error("SMTP password is too long");
  }
  const parsedEmail: NotifyInput["email"] = {
    enabled,
    host,
    port: mail.port,
    security: mail.security,
    username: text(mail.username, 254, "SMTP user names must be printable"),
    from: enabled || mail.from ? email(mail.from) : "",
    to: mail.to.map(email),
    ...(mail.password !== undefined && { password: mail.password }),
  };
  if (enabled && (!host || host.includes(" ") || !parsedEmail.to.length)) {
    throw new Error("Email needs an SMTP host, a sender and at least one recipient");
  }
  if (!Array.isArray(webhook.urls) || webhook.urls.length > webhookLimit) {
    throw new Error(`Use up to ${webhookLimit} webhook URLs`);
  }
  const urls = webhook.urls.map((item) =>
    text(item, 2048, "Webhook URLs must start with http:// or https://"),
  );
  if (urls.some((item) => !isWebhookUrl(item))) {
    throw new Error("Webhook URLs must start with http:// or https://");
  }
  const template = text(webhook.template, 4096, "Webhook templates are limited to 4096 characters");
  if (template) {
    let body: unknown;
    try {
      body = JSON.parse(template);
    } catch {
      body = null;
    }
    if (!body || typeof body !== "object") {
      throw new Error("Webhook template must be a JSON object or array");
    }
  }
  const hooksOn = flag(webhook.enabled);
  if (hooksOn && !urls.length) {
    throw new Error("Add at least one webhook URL");
  }
  return {
    minSeverity: input.minSeverity,
    onClear: flag(input.onClear),
    email: parsedEmail,
    webhook: {
      enabled: hooksOn,
      urls,
      template,
    },
  };
}

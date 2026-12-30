import { askServer } from "@uptimehmi/station-client/request.ts";

export type Certificate = { fingerprint: string; name: string; until: number };
/** The certificate of one PLC: the one it showed last, or else the file imported for it. */
export type PlcCertificateInfo = Certificate & {
  trusted: boolean;
  /** The PLC itself presented it. */
  shown: boolean;
  /** The PLC presents another one than the imported file. */
  differs: boolean;
};
export type AllowedAddress = {
  url: string;
  removable: boolean;
  /** False for the simulated PLC of this PC, which needs no sign-in and no certificate. */
  secure: boolean;
  /** The user name this project signs in with, null without one. */
  login: string | null;
  certificate: PlcCertificateInfo | null;
};
export type Access = {
  addresses: AllowedAddress[];
  waiting: Certificate[];
  trusted: Certificate[];
  own: Certificate | null;
};
/** Sends one decision; answers whether the server accepted it. */
export type Decide = (body: unknown) => Promise<boolean>;
export type TestResult = { ok: boolean; message: string };

/** Reads which PLCs a project may use, or sends one decision about them. */
export const requestAccess = (project: string, body?: unknown) =>
  askServer<Access>(`/api/plc-access/${project}`, body);

/** Connects to one PLC once, apart from the project's own connection. */
export const requestTest = (project: string, url: string) =>
  askServer<TestResult & { access: Access }>(
    `/api/plc-access/${project}/test`,
    { url },
    { timeout: 30000 },
  );

/** People type what is on the PLC's label; OPC UA wants a full address. 4840 is its usual port. */
export function fullAddress(text: string): string {
  const typed = text.trim().replace(/^opc\.tcp:\/\//i, "");
  const [host, ...path] = typed.split("/");
  const url = `opc.tcp://${host.includes(":") ? host : `${host}:4840`}`;
  return path.length ? `${url}/${path.join("/")}` : url;
}

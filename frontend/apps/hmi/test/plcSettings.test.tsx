import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import {
  demoEndpoint,
  emptySource,
  parseSource,
  plcLabel,
  type Source,
} from "@uptimehmi/model/opc.ts";
import { TagOptions } from "@uptimehmi/screens/TagOptions.tsx";
import { mockApi } from "../../../testing/api.ts";
import {
  fullAddress,
  type Access,
  type AllowedAddress,
} from "../src/features/opc/accessRequest.ts";
import { PlcAccess } from "../src/features/opc/PlcAccess.tsx";
import { PlcList } from "../src/features/opc/PlcList.tsx";
import { addPlc, movePlc, removePlc } from "../src/features/opc/plcs.ts";
import { usePlcAccess } from "../src/features/opc/usePlcAccess.ts";

const [url, second, third] = [1, 2, 3].map((n) => `opc.tcp://192.168.0.${n}0:4840`);
const tag = { type: "number" as const, unit: "", min: 0, max: 10, writable: false };
const source: Source = {
  endpoint: url,
  endpoints: [second],
  names: { [url]: "Boiler house" },
  tags: [
    { ...tag, id: "ua_a", label: "Boiler", node: "ns=1;s=P" },
    { ...tag, id: "ua_b", label: "Chiller", node: "ns=1;s=P", endpoint: second },
  ],
};
const file = { fingerprint: "AA:BB", name: "Press PLC", until: 0 };
const shown = { ...file, trusted: false, shown: true, differs: false };
const allowed = (patch: Partial<AllowedAddress> = {}): AllowedAddress => ({
  url,
  removable: true,
  secure: true,
  login: null,
  certificate: null,
  ...patch,
});
const access = (addresses = [allowed()], patch: Partial<Access> = {}): Access => ({
  addresses,
  waiting: [],
  trusted: [],
  own: null,
  ...patch,
});
const press = async (name: string | RegExp) =>
  userEvent.click(await screen.findByRole("button", { name }));

afterEach(cleanup);

type Options = { held?: Source; canDecide?: boolean; approved?: string[]; active?: boolean };

function open(answer: Access, options: Options = {}) {
  const { held = source, canDecide = true, approved = [url, second], active = false } = options;
  const calls = mockApi({
    "plc-access/line": answer,
    "plc-access/line/test": { ok: false, message: "The PLC asks for a name", access: answer },
  });
  const change = vi.fn().mockResolvedValue(true);
  function Page() {
    const security = usePlcAccess("line", vi.fn());
    return (
      <>
        <PlcList
          source={held}
          approved={approved}
          security={security}
          canDecide={canDecide}
          busy={false}
          active={active}
          change={change}
        />
        <PlcAccess project="line" plcs={[url]} canDecide={canDecide} security={security} />
      </>
    );
  }
  render(<Page />);
  const sent = () => calls.filter((call) => call.method === "POST").map((call) => call.body);
  const saved = () => parseSource(change.mock.calls.at(-1)![0] as Source);
  return { sent, saved, change };
}

test("a plain address becomes a full one", () => {
  expect(fullAddress(" 192.168.0.10 ")).toBe(url);
  expect(fullAddress("plc-1:4841/line")).toBe("opc.tcp://plc-1:4841/line");
  expect(fullAddress(url)).toBe(url);
});

test("names, tags and addresses stay together", () => {
  const moved = parseSource(movePlc(source, url, third));
  expect(moved.names).toEqual({ [third]: "Boiler house" });
  expect(moved.tags.map((item) => item.endpoint)).toEqual([undefined, second]);
  const other = parseSource(movePlc(source, second, third));
  expect(other.endpoints).toEqual([third]);
  expect(other.tags[1].endpoint).toBe(third);
  const left = parseSource(removePlc({ ...source, tags: [source.tags[1]] }, url));
  expect(left).toEqual({ endpoint: second, tags: [{ ...source.tags[1], endpoint: undefined }] });
  expect(() => parseSource(addPlc(source, third, "boiler HOUSE"))).toThrow("same name");
  expect(plcLabel(source, second)).toBe("192.168.0.20:4840");
});

test("an administrator adds a PLC by its address, which allows it too", async () => {
  const { sent, saved } = open(access());
  await press("Add PLC");
  const form = within(screen.getByRole("form", { name: "Add a PLC" }));
  await userEvent.type(form.getByLabelText("Name"), "Chiller");
  await userEvent.type(form.getByLabelText("Address"), "192.168.0.30");
  await press("Add to this project");
  await waitFor(() => expect(saved().endpoints).toEqual([second, third]));
  expect(sent()).toEqual([{ action: "approve", url: third }]);
  expect(saved().names).toEqual({ [url]: "Boiler house", [third]: "Chiller" });
});

test("the first real PLC takes the place of the unused demo", async () => {
  const { saved } = open(access(), { held: emptySource, approved: [demoEndpoint, url] });
  await press("Add PLC");
  await userEvent.type(screen.getByLabelText("Address"), url);
  await press("Add to this project");
  await waitFor(() => expect(saved()).toEqual({ endpoint: url, tags: [] }));
});

test("a PLC is renamed", async () => {
  const { saved } = open(access());
  await press("Settings of Boiler house");
  await userEvent.clear(screen.getByLabelText("Name"));
  await userEvent.type(screen.getByLabelText("Name"), "Boiler 2");
  await press("Save name and address");
  await waitFor(() => expect(saved().names).toEqual({ [url]: "Boiler 2" }));
});

test("the certificate a PLC shows is trusted after comparing the fingerprint", async () => {
  const { sent } = open(access([allowed({ certificate: shown })]));
  const ask = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
  expect(await screen.findByText("Not trusted")).toBeTruthy();
  await press("Settings of Boiler house");
  expect(screen.getByText("AA:BB")).toBeTruthy();
  await press("Trust this PLC");
  expect(sent()).toEqual([]);
  await press("Trust this PLC");
  await waitFor(() => expect(sent()).toEqual([{ action: "trust", fingerprint: "AA:BB" }]));
  expect(ask).toHaveBeenCalledTimes(2);
});

test("a certificate is imported for one PLC", async () => {
  const { sent } = open(access());
  await press("Settings of Boiler house");
  await press(/Import certificate/);
  const chosen = new File(["plc"], "plc.der");
  await userEvent.upload(screen.getByLabelText("PLC certificate file"), chosen);
  await press("Import and trust");
  const body = { action: "add-trusted", url, certificate: btoa("plc") };
  await waitFor(() => expect(sent()).toEqual([body]));
});

test("a PLC that shows another certificate than the imported one is pointed out", async () => {
  open(access([allowed({ certificate: { ...shown, differs: true } })]));
  await press("Settings of Boiler house");
  expect(screen.getByText(/not the one from the imported file/)).toBeTruthy();
});

test("each PLC has its own sign-in", async () => {
  const { sent } = open(access([allowed({ login: "hmi" }), allowed({ url: second })]));
  await press("Settings of 192.168.0.20:4840");
  expect(await screen.findByText("Connects without a user name")).toBeTruthy();
  await press("Set PLC sign-in");
  await userEvent.type(screen.getByLabelText("PLC user name"), "cooling");
  await userEvent.type(screen.getByLabelText("PLC password"), "secret");
  await press("Save PLC sign-in");
  const login = { action: "login", url: second, name: "cooling", password: "secret" };
  await waitFor(() => expect(sent()).toEqual([login]));
  await waitFor(() => expect(screen.queryByLabelText("PLC user name")).toBeNull());

  await press("Settings of Boiler house");
  expect(screen.getByText("Signs in as hmi")).toBeTruthy();
  await press("Change PLC sign-in");
  await press("Remove PLC sign-in");
  await waitFor(() => expect(sent().at(-1)).toEqual({ action: "logout", url }));
});

test("one PLC is tested without connecting the project", async () => {
  const { sent } = open(access());
  await press("Settings of Boiler house");
  await press("Test connection");
  expect(await screen.findByText("The PLC asks for a name")).toBeTruthy();
  expect(sent()).toEqual([{ url }]);
});

test("the first PLC keeps its address while the project is connected", async () => {
  open(access(), { active: true });
  await press("Settings of Boiler house");
  expect(screen.getByLabelText<HTMLInputElement>("Address").disabled).toBe(true);
  expect(screen.getByLabelText<HTMLInputElement>("Name").disabled).toBe(false);
});

test("an address that is not allowed is allowed in the settings", async () => {
  const { sent } = open(access([]), { approved: [second] });
  expect(await screen.findByText("Address not allowed")).toBeTruthy();
  await press("Settings of Boiler house");
  await press("Allow address");
  await waitFor(() => expect(sent()).toEqual([{ action: "approve", url }]));
});

test("an engineer can look, test and download, not decide", async () => {
  const certificate = { ...shown, trusted: true };
  const spare = allowed({ url: third });
  open(access([allowed({ certificate }), spare], { own: file }), { canDecide: false });
  const link = await screen.findByRole("link", { name: /Download this server/, hidden: true });
  expect(link.getAttribute("href")).toBe("/api/plc-access/line/certificate");
  await press("Settings of Boiler house");
  expect(screen.getByRole("button", { name: "Test connection" })).toBeTruthy();
  for (const name of [/sign-in/, /trust/i, /certificate/i, /^Remove opc/])
    expect(screen.queryByRole("button", { name, hidden: true })).toBeNull();
  expect(screen.getByText(/an administrator first allows its address/)).toBeTruthy();
});

test("this server's certificate is created, and replaced only after asking", async () => {
  const first = open(access());
  await userEvent.click(
    await screen.findByRole("button", { name: "Create certificate", hidden: true }),
  );
  await waitFor(() => expect(first.sent()).toEqual([{ action: "create-certificate" }]));
  cleanup();
  const again = open(access(undefined, { own: file }));
  vi.spyOn(window, "confirm").mockReturnValueOnce(false);
  await userEvent.click(
    await screen.findByRole("button", { name: "Create a new certificate", hidden: true }),
  );
  expect(again.sent()).toEqual([]);
});

test("the server's own certificate is installed from files", async () => {
  const { sent } = open(access());
  await userEvent.click(await screen.findByText(/This server's certificate/));
  await press(/Install my own certificate/);
  const content = (text: string) => new File([text], "file.pem");
  await userEvent.upload(screen.getByLabelText("Certificate file"), content("own"));
  await userEvent.upload(screen.getByLabelText("Private key file"), content("key"));
  await userEvent.type(screen.getByLabelText("Password of the key file"), "pw");
  await press("Install certificate");
  const body = {
    action: "install-certificate",
    certificate: btoa("own"),
    key: btoa("key"),
    password: "pw",
  };
  await waitFor(() => expect(sent()).toEqual([body]));
});

test("lists of tags are grouped by PLC", () => {
  render(
    <select>
      <TagOptions source={source} />
    </select>,
  );
  expect(screen.getByRole("group", { name: "Boiler house · Read only" })).toBeTruthy();
  expect(screen.getByRole("group", { name: "192.168.0.20:4840 · Read only" })).toBeTruthy();
});

import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, test, vi } from "vitest";
import { mockApi, Refused } from "../../../testing/api.ts";
import { ProjectFolder } from "../src/features/station/ProjectFolder.tsx";

const off = { folder: null, state: "off", message: "", both: false };
const saved = { folder: "D:\\Plants\\Line1", state: "saved", message: "", both: false };
const button = (name: string) => screen.queryByRole<HTMLButtonElement>("button", { name });
const show = (answer: unknown, props: object = {}) => {
  const calls = mockApi({ "project-folder/line": answer });
  render(<ProjectFolder project="line" canChoose editable {...props} />);
  return calls;
};
const sent = (calls: ReturnType<typeof show>) =>
  calls.filter((call) => call.method === "POST").map((call) => call.body);

beforeEach(() => {
  vi.spyOn(window, "confirm").mockReturnValue(true);
});

test("an admin picks a folder and sees that it is up to date", async () => {
  const calls = show((body: unknown) => (body ? saved : off));
  await userEvent.type(
    await screen.findByLabelText(/Folder on the server PC/),
    "D:\\Plants\\Line1",
  );
  await userEvent.click(button("Use this folder")!);
  expect(await screen.findByText("The folder is up to date.")).toBeTruthy();
  expect(screen.getByText("D:\\Plants\\Line1")).toBeTruthy();
  expect(sent(calls)).toEqual([{ action: "set", folder: "D:\\Plants\\Line1" }]);
  expect(button("Load from folder")).toBeNull();
});

test("a refused folder says why", async () => {
  show((body: unknown) => {
    if (body) throw new Refused(400, "The server cannot find this folder");
    return off;
  });
  await userEvent.type(await screen.findByLabelText(/Folder on the server PC/), "D:\\No");
  await userEvent.click(button("Use this folder")!);
  expect((await screen.findByRole("alert")).textContent).toBe("The server cannot find this folder");
});

test("a pulled version is loaded only after a confirmation", async () => {
  const calls = show((body: unknown) => (body ? saved : { ...saved, state: "changed" }));
  await screen.findByText(/after a Git pull/);
  vi.mocked(window.confirm).mockReturnValueOnce(false);
  await userEvent.click(button("Load from folder")!);
  expect(sent(calls)).toEqual([]);
  await userEvent.click(button("Load from folder")!);
  await waitFor(() => expect(sent(calls)).toEqual([{ action: "load" }]));
});

test("a broken file cannot be loaded, only replaced", async () => {
  const calls = show({ ...saved, state: "unusable", message: "project.json is not valid JSON." });
  await screen.findByText("project.json is not valid JSON.");
  expect(button("Load from folder")).toBeNull();
  await userEvent.click(button("Keep this version")!);
  await waitFor(() => expect(sent(calls)).toEqual([{ action: "keep" }]));
});

test("an engineer may load, but not choose the folder", async () => {
  show({ ...saved, state: "changed", both: true }, { canChoose: false });
  await screen.findByText(/both changed/);
  expect(button("Load from folder")!.disabled).toBe(false);
  expect(button("Stop using this folder")).toBeNull();
});

test("nothing is replaced while the station does not accept changes", async () => {
  show({ ...saved, state: "changed" }, { editable: false });
  await screen.findByText(/after a Git pull/);
  expect(button("Load from folder")!.disabled).toBe(true);
  expect(button("Keep this version")!.disabled).toBe(true);
});

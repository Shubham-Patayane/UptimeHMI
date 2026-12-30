import { Save } from "lucide-react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { askServer } from "@uptimehmi/station-client/request.ts";
import { Modal } from "@uptimehmi/screens/stage/Modal.tsx";
import { FormDialog } from "../src/components/Dialog.tsx";
import { Empty } from "../src/components/Empty.tsx";
import { ErrorText } from "../src/components/ErrorText.tsx";
import { FormButtons } from "../src/components/FormButtons.tsx";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let host: HTMLDivElement;
let root: Root;
const show = (node: React.ReactNode) => act(() => root.render(node));
const labels = () => [...host.querySelectorAll("button")].map((button) => button.textContent);

beforeEach(() => {
  // jsdom has no showModal of its own.
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

test("an error is announced, and without one nothing is shown", () => {
  show(<ErrorText>{""}</ErrorText>);
  expect(host.innerHTML).toBe("");
  show(
    <ErrorText as="p" banner>
      Offline
    </ErrorText>,
  );
  expect(host.innerHTML).toBe('<p class="banner danger" role="alert">Offline</p>');
});

test("an empty message is an alert only when loading failed", () => {
  show(<Empty>No tags</Empty>);
  expect(host.querySelector("[role=alert]")).toBeNull();
  show(<Empty error>No reply</Empty>);
  expect(host.querySelector("[role=alert]")?.textContent).toBe("No reply");
});

test("form buttons submit the form, and Cancel does not", () => {
  const cancel = vi.fn();
  const submit = vi.fn((event: Event) => event.preventDefault());
  host.addEventListener("submit", submit);
  show(
    <form>
      <FormButtons submit="Save" icon={Save} onCancel={cancel} />
    </form>,
  );
  expect(labels()).toEqual(["Save", "Cancel"]);
  act(() => host.querySelectorAll("button")[1].click());
  expect(cancel).toHaveBeenCalledOnce();
  expect(submit).not.toHaveBeenCalled();
  act(() => host.querySelectorAll("button")[0].click());
  expect(submit).toHaveBeenCalledOnce();
});

test("a form window is named by its title and hands over its form", () => {
  const submit = vi.fn();
  const close = vi.fn();
  show(
    <FormDialog title="New project" onSubmit={submit} onClose={close}>
      <input name="name" defaultValue="Line 1" />
      <button>Create</button>
    </FormDialog>,
  );
  const dialog = host.querySelector("dialog")!;
  expect(dialog.open).toBe(true);
  const title = document.getElementById(dialog.getAttribute("aria-labelledby")!);
  expect(title?.textContent).toBe("New project");
  act(() => host.querySelectorAll("button")[1].click());
  expect(new FormData(submit.mock.calls[0][0]).get("name")).toBe("Line 1");
  act(() => host.querySelector<HTMLButtonElement>("[aria-label=Cancel]")!.click());
  expect(close).toHaveBeenCalledOnce();
});

test("a panel over the screen closes with Escape or a press beside it, not inside it", () => {
  const close = vi.fn();
  show(
    <Modal title="Pump 1" onClose={close}>
      <p>Details</p>
    </Modal>,
  );
  const press = (selector: string) =>
    act(() => {
      const target = document.querySelector(selector)!;
      target.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));
    });
  press(".sb-modal p");
  expect(close).not.toHaveBeenCalled();
  press(".sb-modal-backdrop");
  act(() => void document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })));
  expect(close).toHaveBeenCalledTimes(2);
});

test("a refused request says what the server said, or a text of its own", async () => {
  const answer = (body: string, status: number) =>
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(body, { status })));
  answer('"Address not allowed"', 400);
  await expect(askServer("/api/x")).rejects.toThrow("Address not allowed");
  answer("<html>", 502);
  await expect(askServer("/api/x")).rejects.toThrow("The server refused the request");
  answer('{"ok":true}', 200);
  expect(await askServer("/api/x", { a: 1 })).toEqual({ ok: true });
  expect(fetch).toHaveBeenLastCalledWith("/api/x", expect.objectContaining({ method: "POST" }));
});

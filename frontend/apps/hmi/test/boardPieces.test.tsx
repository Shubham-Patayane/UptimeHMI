import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Copy } from "lucide-react";
import { expect, test, vi } from "vitest";
import { MoreMenu } from "../src/components/MoreMenu.tsx";
import { TimeBar } from "../src/components/TimeBar.tsx";
import { useCopy } from "../src/components/useCopy.ts";

test("a time bar places its parts and leaves out those outside its range", () => {
  render(
    <TimeBar
      label="Pump"
      range={{ from: 1000, to: 2000 }}
      parts={[
        { from: 0, to: 500, tone: "ok", label: "Before" },
        { from: 500, to: 1250, tone: "ok", label: "Running" },
        { from: 1250, to: 1500, tone: "bad", label: "Failed" },
      ]}
    />,
  );
  const parts = [...screen.getByRole("img", { name: "Pump" }).children] as HTMLElement[];
  expect(parts.map((part) => [part.dataset.tone, part.style.left])).toEqual([
    ["ok", "0%"],
    ["bad", "25%"],
  ]);
  expect(parts[1].title).toMatch(/^Failed, /);
});

test("the more menu opens and closes with its button and gives the focus back", async () => {
  const run = vi.fn();
  render(<MoreMenu label="More" items={[{ label: "Copy link", icon: Copy, run }]} />);
  const more = screen.getByRole("button", { name: "More" });
  await userEvent.click(more);
  expect(more.getAttribute("aria-expanded")).toBe("true");
  await userEvent.click(more);
  expect(screen.queryByRole("menu")).toBeNull();
  await userEvent.click(more);
  await userEvent.keyboard("{Escape}");
  expect(screen.queryByRole("menu")).toBeNull();
  expect(document.activeElement).toBe(more);
  await userEvent.click(more);
  await userEvent.click(screen.getByRole("menuitem", { name: "Copy link" }));
  expect(run).toHaveBeenCalledOnce();
});

test("copying falls back to a window that shows the text", async () => {
  const user = userEvent.setup();
  function Link() {
    const { copied, copy } = useCopy();
    return (
      <button onClick={() => void copy("the link", "Copy it")}>{copied ? "Copied" : "Copy"}</button>
    );
  }
  render(<Link />);
  await user.click(screen.getByRole("button"));
  expect(await screen.findByText("Copied")).toBeTruthy();
  expect(await navigator.clipboard.readText()).toBe("the link");
  vi.spyOn(navigator.clipboard, "writeText").mockRejectedValue(new Error("not secure"));
  const prompt = vi.spyOn(window, "prompt").mockReturnValue(null);
  await user.click(screen.getByRole("button"));
  expect(prompt).toHaveBeenCalledWith("Copy it", "the link");
});

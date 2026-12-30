import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { RailDock } from "../src/shell/RailDock.tsx";
import { isMini, railPane, railStep, railWidth } from "../src/shell/railWidth.ts";
import { useRail } from "../src/shell/useRail.ts";

function Menu() {
  const rail = useRail();
  return (
    <>
      <RailDock rail={rail}>{(onPin) => <button onClick={onPin}>pin</button>}</RailDock>
      <output>{`${rail.pinned} ${rail.width} ${rail.mini}`}</output>
      <button onClick={rail.toggle}>top bar</button>
    </>
  );
}
const menu = () => screen.queryByRole("button", { name: "pin" });
const state = () => screen.getByRole("status").textContent;

test("a width between the symbols and the names jumps to one of them", () => {
  expect([20, 159, 160, 180, 300].map(railWidth)).toEqual([76, 76, 172, 180, 300]);
  // One key press leaves the symbols, and one goes back.
  expect(isMini(railWidth(railPane.min + railStep(railPane.min)))).toBe(false);
  expect(isMini(railWidth(172 - railStep(172)))).toBe(true);
});

describe("the dock of the side menu", () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => void vi.useRealTimers());

  test("the width is changed by keyboard and kept", () => {
    const { unmount } = render(<Menu />);
    fireEvent.keyDown(screen.getByRole("separator"), { key: "Home" });
    expect(state()).toBe("true 76 true");
    unmount();
    render(<Menu />);
    expect(state()).toBe("true 76 true");
    fireEvent.keyDown(screen.getByRole("separator"), { key: "ArrowRight" });
    expect(state()).toBe("true 172 false");
  });

  test("unpinned, it hides after the mouse leaves and returns at the edge", () => {
    vi.useFakeTimers();
    const { container } = render(<Menu />);
    fireEvent.click(menu()!);
    expect(menu()).toBeTruthy();
    const dock = container.querySelector(".rail-dock")!;
    fireEvent.pointerLeave(dock, { pointerType: "mouse" });
    fireEvent.pointerEnter(dock);
    act(() => void vi.advanceTimersByTime(1000));
    expect(menu()).toBeTruthy();
    fireEvent.pointerLeave(dock, { pointerType: "mouse" });
    act(() => void vi.advanceTimersByTime(1000));
    expect(menu()).toBeNull();
    fireEvent.pointerEnter(container.querySelector(".rail-edge")!);
    expect(menu()).toBeTruthy();
  });

  test("a press on the page or Escape hides it, and the top bar pins it again", async () => {
    localStorage.setItem("uptimehmi-rail", "closed");
    const { container } = render(<Menu />);
    const peek = () => fireEvent.pointerEnter(container.querySelector(".rail-edge")!);
    expect(menu()).toBeNull();
    peek();
    fireEvent.pointerDown(document.body);
    expect(menu()).toBeNull();
    peek();
    await userEvent.keyboard("{Escape}");
    expect(menu()).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "top bar" }));
    expect(menu()).toBeTruthy();
    expect(localStorage.getItem("uptimehmi-rail")).toBe("open");
  });
});

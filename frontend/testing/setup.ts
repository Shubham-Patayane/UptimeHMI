import { cleanup } from "@testing-library/react";
import { afterEach, beforeEach, vi } from "vitest";

// The simulated browser has no layout engine, so the parts of it that components ask for are filled in here.
class Observer {
  observe() {}
  unobserve() {}
  disconnect() {}
}

// Newer Node versions have an empty localStorage of their own, which hides the simulated browser's.
const { window: page } = (globalThis as unknown as { jsdom: { window: Window } }).jsdom;
Object.defineProperty(globalThis, "localStorage", { value: page.localStorage, configurable: true });

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", Observer);
  vi.stubGlobal("IntersectionObserver", Observer);
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: false,
    media: query,
    addEventListener() {},
    removeEventListener() {},
  }));
  // A test that talks to the station must say what it answers, see mockApi.
  vi.stubGlobal("fetch", () => Promise.reject(new Error("No station in this test")));
  Element.prototype.setPointerCapture = () => {};
  Element.prototype.releasePointerCapture = () => {};
  Element.prototype.scrollIntoView = () => {};
  HTMLCanvasElement.prototype.getContext = (() => null) as never;
  URL.createObjectURL = () => "blob:test";
  URL.revokeObjectURL = () => {};
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  location.hash = "";
  delete document.documentElement.dataset.theme;
});

import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";
import type { Box, Size, Spot } from "@uptimehmi/screens/layout/boxes.ts";
import type { View } from "./useView.ts";

type Options = {
  workspace: RefObject<HTMLDivElement | null>;
  surface: RefObject<HTMLDivElement | null>;
  page: Size;
  /** The visible part of the workspace. */
  room: Size;
  scale: number;
  view: View;
  /** The selected widget, which is scrolled to when it is out of sight. */
  selected?: Box & { id: string };
};

const edge = 24;

const sizeOf = (space: HTMLElement) => `${space.clientWidth}×${space.clientHeight}`;

/** Scroll so that this point of the page is in the middle of the workspace. */
function lookAt(space: HTMLElement, surface: HTMLElement, scale: number, at: Spot) {
  const from = space.getBoundingClientRect();
  const page = surface.getBoundingClientRect();
  space.scrollLeft += page.left - from.left + at.x * scale - space.clientWidth / 2;
  space.scrollTop += page.top - from.top + at.y * scale - space.clientHeight / 2;
}

/** The middle of the page, or its top left corner when it is larger than the workspace. */
function home(page: Size, room: Size, scale: number): Spot {
  const start = (size: number, seen: number) =>
    size * scale > seen ? (seen / 2 - edge) / scale : size / 2;
  return { x: start(page.width, room.width), y: start(page.height, room.height) };
}

/** Scrolls the room around the page: opens on the page and keeps the same spot in view while zooming. */
export function useRoomView({ workspace, surface, page, room, scale, view, selected }: Options) {
  const middle = useRef<Spot | null>(null);
  // Where the page was last put, and the scroll position that gave.
  const rest = useRef<{ at: Spot; left: number; top: number } | null>(null);
  const seen = useRef(selected?.id);
  // The size of the workspace when the page was last put in place.
  const placed = useRef("");
  const { width, height } = page;

  useLayoutEffect(() => {
    // Zooming starts from the page as it was put; fitting starts over.
    middle.current = view.zoom ? (middle.current ?? rest.current?.at ?? null) : null;
  }, [view]);

  useLayoutEffect(() => {
    if (!room.width) return;
    const at = middle.current ?? home({ width, height }, room, scale);
    const space = workspace.current!;
    lookAt(space, surface.current!, scale, at);
    rest.current = { at, left: space.scrollLeft, top: space.scrollTop };
    placed.current = sizeOf(space);
  }, [workspace, surface, width, height, room, scale, view]);

  useEffect(() => {
    const space = workspace.current!;
    const remember = () => {
      // A panel beside it just opened or closed: the page is about to be put in place again.
      if (sizeOf(space) !== placed.current) return;
      // Putting the page in place scrolls too, and that says nothing about what the user looks at.
      const { at: spot, left, top } = rest.current!;
      if (space.scrollLeft === left && space.scrollTop === top) {
        if (middle.current) middle.current = spot;
        return;
      }
      const from = space.getBoundingClientRect();
      const at = surface.current!.getBoundingClientRect();
      middle.current = {
        x: (from.left + space.clientWidth / 2 - at.left) / scale,
        y: (from.top + space.clientHeight / 2 - at.top) / scale,
      };
    };
    space.addEventListener("scroll", remember);
    return () => space.removeEventListener("scroll", remember);
  }, [workspace, surface, scale]);

  useEffect(() => {
    if (seen.current === selected?.id) return;
    seen.current = selected?.id;
    if (!selected) return;
    const space = workspace.current!;
    const from = space.getBoundingClientRect();
    const at = surface.current!.getBoundingClientRect();
    const left = at.left + selected.x * scale;
    const top = at.top + selected.y * scale;
    const inSight =
      left < from.left + space.clientWidth &&
      left + selected.w * scale > from.left &&
      top < from.top + space.clientHeight &&
      top + selected.h * scale > from.top;
    if (!inSight)
      lookAt(space, surface.current!, scale, {
        x: selected.x + selected.w / 2,
        y: selected.y + selected.h / 2,
      });
  }, [workspace, surface, scale, selected]);
}

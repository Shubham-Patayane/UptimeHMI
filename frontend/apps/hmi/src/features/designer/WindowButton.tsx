import { useEffect, useState } from "react";
import { AppWindow, Maximize2, Minimize2 } from "lucide-react";

type Props = {
  /** The designer already has a window of its own. */
  ownWindow: boolean;
  /** Unsaved edits stay in this window, so it only moves when there are none. */
  dirty: boolean;
  onPopOut: () => void;
};

/** Moves the designer to its own window and, in there, fills the screen with it. */
export function WindowButton({ ownWindow, dirty, onPopOut }: Props) {
  if (ownWindow) return document.fullscreenEnabled ? <FullScreenButton /> : null;
  return (
    <button
      className="sb-bar-icon"
      aria-label="Open in its own window"
      title={
        dirty
          ? "Save or discard your changes first, then open the designer in its own window"
          : "Open the designer in its own window, for example on a second screen"
      }
      disabled={dirty}
      onClick={onPopOut}
    >
      <AppWindow size={16} />
    </button>
  );
}

function FullScreenButton() {
  const [full, setFull] = useState(!!document.fullscreenElement);
  useEffect(() => {
    const change = () => setFull(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", change);
    return () => document.removeEventListener("fullscreenchange", change);
  }, []);
  const label = full ? "Exit full screen" : "Full screen";
  const toggle = () =>
    full ? document.exitFullscreen() : document.documentElement.requestFullscreen();
  return (
    <button
      className="sb-bar-icon"
      aria-label={label}
      title={full ? `${label} (Esc)` : label}
      onClick={() =>
        void toggle().catch(() => {
          // The browser refused; the button keeps showing the real state.
        })
      }
    >
      {full ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
    </button>
  );
}

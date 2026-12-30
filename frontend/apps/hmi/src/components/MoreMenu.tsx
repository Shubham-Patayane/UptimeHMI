import { useRef, useState } from "react";
import { Ellipsis } from "lucide-react";
import { ContextMenu, type MenuItem } from "./ContextMenu.tsx";

/** The ⋯ button for actions that are needed less often. */
export function MoreMenu({ label, items }: { label: string; items: MenuItem[] }) {
  const button = useRef<HTMLButtonElement>(null);
  const [at, setAt] = useState<{ x: number; y: number }>();
  function toggle() {
    const { right, bottom } = button.current!.getBoundingClientRect();
    setAt(at ? undefined : { x: right, y: bottom + 4 });
  }
  return (
    <>
      <button
        ref={button}
        type="button"
        className="btn"
        aria-label={label}
        title={label}
        aria-haspopup="menu"
        aria-expanded={!!at}
        onClick={toggle}
      >
        <Ellipsis />
      </button>
      {at && (
        <ContextMenu
          {...at}
          align="end"
          anchor={button.current}
          items={items}
          onClose={() => {
            setAt(undefined);
            button.current?.focus({ preventScroll: true });
          }}
        />
      )}
    </>
  );
}

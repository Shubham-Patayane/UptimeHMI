import type { Page, Variant } from "@uptimehmi/model/screens.ts";
import { ArrowUpRight } from "lucide-react";
import { useScreenText } from "../layout/translations.ts";

/** Opens another page, in place or as a pop-up. */
export function PageLink({
  label,
  target,
  dialog,
  active,
  open,
  variant = "card",
}: {
  label: string;
  target?: Page;
  dialog: boolean;
  active: boolean;
  open?: (id: string) => void;
  variant?: Variant;
}) {
  const name = useScreenText()(target?.name ?? "");
  return (
    <button
      type="button"
      className="sb-nav"
      data-variant={variant}
      disabled={!open || !target}
      aria-current={active ? "page" : undefined}
      title={target ? `Open ${name}${dialog ? " in a pop-up" : ""}` : undefined}
      onClick={() => target && open?.(target.id)}
    >
      <span className="sb-nav-text">
        <strong>{label}</strong>
        {target ? <small>{name}</small> : <small className="sb-note">No target</small>}
      </span>
      <ArrowUpRight size={20} aria-hidden="true" />
    </button>
  );
}

import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";

/** The last row of a form: the button that submits it, and Cancel. */
export function FormButtons({
  submit,
  icon: Icon,
  disabled,
  onCancel,
  children,
}: {
  submit: string;
  icon: LucideIcon;
  disabled?: boolean;
  onCancel: () => void;
  /** More fields or buttons, in front of both. */
  children?: ReactNode;
}) {
  return (
    <div className="row">
      {children}
      <button className="btn primary" disabled={disabled}>
        <Icon />
        {submit}
      </button>
      <button type="button" className="btn" onClick={onCancel}>
        Cancel
      </button>
    </div>
  );
}

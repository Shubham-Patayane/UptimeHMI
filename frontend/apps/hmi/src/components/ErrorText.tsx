import type { ReactNode } from "react";

/** Shows an error and has it read aloud. Without an error it shows nothing. */
export function ErrorText({
  as: Tag = "span",
  banner = false,
  children,
}: {
  /** `span` inside a form or row, `div` for a line of its own. */
  as?: "span" | "div" | "p";
  /** In a coloured bar, for an error about the whole page. */
  banner?: boolean;
  children: ReactNode;
}) {
  if (!children) return null;
  return (
    <Tag className={banner ? "banner danger" : "danger"} role="alert">
      {children}
    </Tag>
  );
}

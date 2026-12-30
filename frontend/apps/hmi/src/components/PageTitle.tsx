import type { ReactNode } from "react";

export type PageName = { title: string; text: string };

/** The name of a page, what it is for and the button that belongs to it. */
export function PageTitle({
  title,
  text,
  children,
}: {
  title: string;
  /** Left out on a page that says something of its own below its title. */
  text?: string;
  children?: ReactNode;
}) {
  return (
    <div className="title">
      <div>
        <h1>{title}</h1>
        {text && <p>{text}</p>}
      </div>
      {children}
    </div>
  );
}

import type { ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { sectionIcon, type SectionTitle } from "./sectionIcons.ts";

type Props = { title: SectionTitle; className?: string; children: ReactNode };

/** One folding group of fields in the properties panel. */
export function InspectorSection({ title, className = "", children }: Props) {
  const Icon = sectionIcon(title);
  return (
    <details open className="sb-insp-sec">
      <summary>
        <Icon size={14} aria-hidden="true" />
        {title}
        <ChevronDown className="sb-insp-fold" size={14} aria-hidden="true" />
      </summary>
      <div className={`sb-insp-fields ${className}`.trim()}>{children}</div>
    </details>
  );
}

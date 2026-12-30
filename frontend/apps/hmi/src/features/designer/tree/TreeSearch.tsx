import { useEffect, useRef } from "react";
import { Search, X } from "lucide-react";
import { typing } from "../../../typing.ts";

type Props = { query: string; onChange: (query: string) => void };

/** The search field above the tree. */
export function TreeSearch({ query, onChange }: Props) {
  const search = useRef<HTMLInputElement>(null);

  // "/" jumps to the tree search from anywhere in the app while the designer is open.
  useEffect(() => {
    function onKey(e: globalThis.KeyboardEvent) {
      if (e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey || typing(e.target)) return;
      e.preventDefault();
      search.current?.focus();
      search.current?.select();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="sb-tree-search">
      <Search size={13} />
      <input
        ref={search}
        value={query}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Find a page, layer or widget"
        title="Press / to search"
        aria-label="Find a page, layer or widget"
        aria-keyshortcuts="/"
        onKeyDown={(e) => {
          if (e.key === "Escape" && query) {
            e.stopPropagation();
            onChange("");
          }
        }}
      />
      {query && (
        <button className="sb-tree-icon" aria-label="Clear search" onClick={() => onChange("")}>
          <X size={13} />
        </button>
      )}
    </div>
  );
}

import { useEffect, useState } from "react";

/** Copies text to the clipboard; `copied` is true for two seconds after it. */
export function useCopy() {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);

  /** Browsers allow it on secure pages only; elsewhere a window shows the text to copy. */
  async function copy(text: string, what: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      window.prompt(what, text);
    }
  }
  return { copied, copy };
}

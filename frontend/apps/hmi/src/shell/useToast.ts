import { useEffect, useState } from "react";

/** A short message at the bottom of the window that goes away by itself. */
export function useToast() {
  const [toast, notify] = useState("");
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => notify(""), 3800);
    return () => clearTimeout(timer);
  }, [toast]);
  return { toast, notify };
}

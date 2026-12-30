import { useEffect, useState } from "react";
import type { clockFormats } from "@uptimehmi/model/screens.ts";

const clockOptions: Record<(typeof clockFormats)[number], Intl.DateTimeFormatOptions> = {
  "24h": { hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" },
  "12h": { hour: "numeric", minute: "2-digit", second: "2-digit", hour12: true },
  datetime: {
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  },
};

export function LiveClock({ format }: { format: (typeof clockFormats)[number] }) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);
  return (
    <time className="sb-clock" dateTime={now.toISOString()}>
      {now.toLocaleString(undefined, clockOptions[format])}
    </time>
  );
}

export function time(at: number) {
  return new Date(at).toLocaleTimeString("en-GB", { hour12: false });
}

export const stamp = (at: number) => new Date(at).toLocaleString("en-GB");
export const day = (at: number) => new Date(at).toLocaleDateString("en-GB");
/** Hours and minutes. */
export const clock = (at: number) =>
  new Date(at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });

/** When something began: the time if it was today, otherwise the date. */
export const since = (at: number, now: number) =>
  day(at) === day(now)
    ? clock(at)
    : new Date(at).toLocaleDateString("en-GB", { day: "numeric", month: "short" });

/** A length of time in words, such as "12 minutes". */
export function duration(ms: number) {
  const minutes = Math.floor(ms / 60_000);
  const [n, unit] =
    minutes < 120
      ? [minutes, "minute"]
      : minutes < 48 * 60
        ? [Math.floor(minutes / 60), "hour"]
        : [Math.floor(minutes / 1440), "day"];
  if (!n) return "less than a minute";
  return `${n} ${unit}${n === 1 ? "" : "s"}`;
}

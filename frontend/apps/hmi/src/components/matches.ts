/** Whether every typed word occurs somewhere in the texts, in any letter case. */
export function matches(query: string, ...texts: string[]): boolean {
  const text = texts.join(" ").toLowerCase();
  return query
    .toLowerCase()
    .split(/\s+/)
    .every((word) => text.includes(word));
}

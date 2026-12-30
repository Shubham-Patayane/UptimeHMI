import { limits, type Page } from "@uptimehmi/model/screens.ts";
import { newId } from "@uptimehmi/model/newId.ts";

export function nextPageName(pages: Page[]): string {
  let n = pages.length + 1;
  while (pages.some((item) => item.name.trim().toLowerCase() === `page ${n}`)) n++;
  return `Page ${n}`;
}

export function duplicatePage(pages: Page[], page: Page): Page {
  if (pages.length >= limits.pages) {
    throw new Error(`Use up to ${limits.pages} pages`);
  }
  const taken = new Set(pages.flatMap((p) => [p.id, ...p.widgets.map((w) => w.id)]));
  function freshId() {
    let id = newId();
    while (taken.has(id)) id = newId();
    taken.add(id);
    return id;
  }

  const names = new Set(pages.map((p) => p.name.trim().toLowerCase()));
  const base = Array.from(page.name.trim() || "Page");
  for (let n = 1; ; n++) {
    const suffix = n === 1 ? " copy" : ` copy ${n}`;
    while (base.join("").length + suffix.length > limits.name) base.pop();
    const name = base.join("").trimEnd() + suffix;
    if (!names.has(name.toLowerCase())) {
      return {
        ...page,
        id: freshId(),
        name,
        widgets: page.widgets.map((w) => ({ ...w, id: freshId() })),
      };
    }
  }
}

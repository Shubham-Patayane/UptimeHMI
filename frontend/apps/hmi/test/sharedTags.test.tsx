import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vitest";
import type { Share, SharedTag } from "@uptimehmi/model/sharedTags.ts";
import type { Quality } from "@uptimehmi/model/tags.ts";
import { mockApi } from "../../../testing/api.ts";
import { SharedTags } from "../src/features/shared/SharedTags.tsx";
import { takeTag } from "../src/features/shared/sharing.ts";

const offered = {
  id: "ua_1",
  label: "Tank level",
  unit: "%",
  type: "number" as const,
  min: 0,
  max: 100,
};
const line1 = { id: "line-1", name: "Line 1", tags: [offered] };
const own = [{ ...offered, id: "speed", label: "Speed", writable: false }];
const taken = takeTag(line1, offered, []);
const projects = [
  { id: "line-1", name: "Line 1" },
  { id: "line-3", name: "Line 3" },
];
const press = (name: string) => userEvent.click(screen.getByRole("button", { name }));

function show(sharedTags: SharedTag[] = [], shares: Share[] = [], quality?: Quality) {
  mockApi({ "shared-tags/line-2": { offers: [line1], projects } });
  const save = vi.fn().mockResolvedValue(undefined);
  render(
    <SharedTags
      project="line-2"
      taken={sharedTags}
      shares={shares}
      own={own}
      online
      values={{ [taken.id]: 40 }}
      quality={quality && { [taken.id]: quality }}
      save={save}
    />,
  );
  return save;
}

test("a tag of another project is added with a readable ID", async () => {
  const save = show();
  await userEvent.click(await screen.findByRole("button", { name: "Add Tank level from Line 1" }));
  expect(save).toHaveBeenCalledWith({
    sharedTags: [{ ...offered, id: "sh_line_1_tank_level", project: "line-1", source: "ua_1" }],
  });
  expect(takeTag(line1, offered, [taken.id]).id).toBe("sh_line_1_tank_level_2");
});

test("a used tag shows its value and is not offered again", async () => {
  show([taken]);
  const list = within(screen.getByRole("region", { name: "Tags from other projects" }));
  expect(await list.findByText(/Line 1 ·/)).toBeTruthy();
  expect(list.getByTitle("40")).toBeTruthy();
  expect(list.queryByRole("button", { name: /^Add/ })).toBeNull();
});

test("a used tag says why it has no value", () => {
  const status = "Project is not running";
  show([taken], [], { status, good: false, stale: false, sourceAt: null });
  expect(screen.getByText(status)).toBeTruthy();
});

test("a tag is shared with the projects that were ticked", async () => {
  const save = show();
  await screen.findByRole("button", { name: /^Add/ });
  await press("Share a tag");
  await userEvent.selectOptions(screen.getByLabelText("Who may read it"), "some");
  expect(screen.getByRole<HTMLButtonElement>("button", { name: "Share" }).disabled).toBe(true);
  await userEvent.click(screen.getByLabelText("Line 3"));
  await press("Share");
  expect(save).toHaveBeenCalledWith({ shares: [{ tag: "speed", with: ["line-3"] }] });
});

test("sharing ends after a question", async () => {
  const save = show([], [{ tag: "speed", with: ["line-3"] }]);
  expect(await screen.findByText("Line 3")).toBeTruthy();
  vi.stubGlobal("confirm", () => true);
  await press("Stop sharing Speed");
  expect(save).toHaveBeenCalledWith({ shares: [] });
});

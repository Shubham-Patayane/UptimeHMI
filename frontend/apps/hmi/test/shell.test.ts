import assert from "node:assert/strict";
import { test } from "vitest";
import {
  parseRoute,
  projectIdFromPath,
  stationBaseFromPath,
} from "@uptimehmi/station-client/route.ts";
import { emptyShell, shellProjectName } from "../src/shell/state.ts";

const views = { overview: 1, screens: 1, designer: 1, alarms: 1 };

test("projects, panel and designer routes keep the current URLs", () => {
  assert.deepEqual(parseRoute("/projects", "", views), {
    area: "projects",
    projectId: undefined,
    view: "overview",
    runtime: false,
  });
  assert.equal(parseRoute("/projects/north/", "#screens", views).area, "panel");
  assert.equal(parseRoute("/projects/north/", "#screens", views).projectId, "north");
  assert.equal(parseRoute("/projects/north/", "#designer", views).area, "designer");
  assert.equal(parseRoute("/projects/north/", "#designer-window", views).view, "designer");
  assert.equal(parseRoute("/projects/north/", "#designer-window:page-2", views).area, "designer");
  assert.equal(parseRoute("/projects/north/", "#runtime", views).runtime, true);
  assert.equal(parseRoute("/projects/north/", "#runtime", views).view, "screens");
  assert.equal(parseRoute("/", "#alarms", views).view, "alarms");
  assert.equal(parseRoute("/panel", "", views).area, "panel");
  assert.equal(parseRoute("/designer", "", views).area, "designer");
  assert.equal(parseRoute("/projects/north/designer", "", views).area, "designer");
  assert.equal(parseRoute("/projects/north/panel", "#screens", views).area, "panel");
  assert.equal(parseRoute("/projects/north/designer", "#screens", views).view, "screens");
});

test("project id and station API base follow managed and standalone paths", () => {
  assert.equal(projectIdFromPath("/projects/north/"), "north");
  assert.equal(projectIdFromPath("/projects/north/designer"), "north");
  assert.equal(projectIdFromPath("/projects/north/panel/"), "north");
  assert.equal(projectIdFromPath("/"), undefined);
  assert.equal(projectIdFromPath("/projects"), undefined);
  assert.equal(stationBaseFromPath("/projects/north/designer"), "/projects/north");
  assert.equal(stationBaseFromPath("/"), "");
});

test("shell state names the current project and starts signed out", () => {
  const blank = emptyShell("projects");
  assert.equal(blank.session.user, undefined);
  assert.deepEqual(blank.liveTags.values, {});
  assert.equal(shellProjectName(blank), "HMI");
  assert.equal(
    shellProjectName({ ...blank, project: { ...blank.project, id: "north", name: "North plant" } }),
    "North plant",
  );
});

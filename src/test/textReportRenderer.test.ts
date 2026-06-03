import assert from "node:assert/strict";
import test from "node:test";
import { TextReportRenderer } from "../delivery/textReportRenderer.js";

test("renders inbox open task count", () => {
  const text = new TextReportRenderer().render({
    dateKey: "2026-06-02",
    completedCount: 1,
    tasks: [],
    hasEnoughHistory: true,
    inboxOpenTaskCount: 7,
    inboxProjectName: "Inbox",
  });

  assert.match(text, /Inbox \(Inbox\): 7 открытых задач/);
});

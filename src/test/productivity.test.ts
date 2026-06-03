import assert from "node:assert/strict";
import test from "node:test";
import { buildProductivityReport } from "../analytics/productivity.js";
import type { CompletedTaskEvent } from "../types.js";

function event(id: string, title: string, completedAt: string): CompletedTaskEvent {
  return { id, title, completedAt, source: "manual" };
}

test("counts only yesterday tasks in configured timezone", () => {
  const report = buildProductivityReport(
    [
      event("1", "yesterday", "2026-06-01T12:00:00.000Z"),
      event("2", "today", "2026-06-02T12:00:00.000Z"),
    ],
    {
      now: new Date("2026-06-02T09:00:00.000Z"),
      timezone: "Europe/Moscow",
      hasEnoughHistory: true,
    },
  );

  assert.equal(report.dateKey, "2026-06-01");
  assert.equal(report.completedCount, 1);
  assert.equal(report.tasks[0].title, "yesterday");
});

test("reports zero tasks when history exists", () => {
  const report = buildProductivityReport([], {
    now: new Date("2026-06-02T09:00:00.000Z"),
    timezone: "Europe/Moscow",
    hasEnoughHistory: true,
  });

  assert.equal(report.completedCount, 0);
  assert.equal(report.hasEnoughHistory, true);
});

test("keeps insufficient history flag", () => {
  const report = buildProductivityReport([], {
    now: new Date("2026-06-02T09:00:00.000Z"),
    timezone: "Europe/Moscow",
    hasEnoughHistory: false,
  });

  assert.equal(report.hasEnoughHistory, false);
});

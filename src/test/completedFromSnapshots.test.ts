import assert from "node:assert/strict";
import test from "node:test";
import { detectCompletedEventsFromSnapshots } from "../analytics/completedFromSnapshots.js";
import type { TaskSnapshot } from "../types.js";

test("does not treat tasks from failed projects as completed", () => {
  const previous: TaskSnapshot = {
    id: "previous",
    capturedAt: "2026-06-01T00:00:00.000Z",
    tasks: [
      {
        id: "task-1",
        title: "task from failed project",
        projectId: "failed-project",
        isCompleted: false,
      },
    ],
  };
  const current: TaskSnapshot = {
    id: "current",
    capturedAt: "2026-06-02T00:00:00.000Z",
    tasks: [],
    failedProjectIds: ["failed-project"],
  };

  const events = detectCompletedEventsFromSnapshots(previous, current, {
    failedProjectIds: ["failed-project"],
  });

  assert.equal(events.length, 0);
});

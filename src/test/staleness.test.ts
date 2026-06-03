import assert from "node:assert/strict";
import test from "node:test";
import {
  buildStaleBacklogTaskItems,
  formatStaleTaskDebug,
  taskAgePenalty,
  wasStaleOn,
} from "../analytics/staleness.js";
import type { NormalizedTask } from "../types.js";

const task = (overrides: Partial<NormalizedTask> = {}): NormalizedTask => ({
  id: "1",
  title: "Старая задача",
  isCompleted: false,
  createdAt: "2026-05-20T10:00:00.000Z",
  modifiedAt: "2026-05-28T10:00:00.000Z",
  ...overrides,
});

test("wasStaleOn respects 3 free days", () => {
  const asOf = new Date("2026-06-03T21:00:00.000Z");
  assert.equal(wasStaleOn(task(), asOf, 3), true);
  assert.equal(taskAgePenalty(task(), asOf, 3), 3);
});

test("wasStaleOn ignores tasks created after asOf", () => {
  const asOf = new Date("2026-06-01T21:00:00.000Z");
  assert.equal(
    wasStaleOn(task({ createdAt: "2026-06-02T10:00:00.000Z" }), asOf, 3),
    false,
  );
});

test("buildStaleBacklogTaskItems returns sorted debug items", () => {
  const asOf = new Date("2026-06-03T21:00:00.000Z");
  const items = buildStaleBacklogTaskItems(
    [
      { task: task({ title: "A", modifiedAt: "2026-05-29T10:00:00.000Z" }), projectName: "proj" },
      { task: task({ title: "B", modifiedAt: "2026-05-20T10:00:00.000Z" }), projectName: "proj" },
    ],
    asOf,
    3,
  );

  assert.equal(items.length, 2);
  assert.equal(items[0]?.title, "B");
  assert.match(formatStaleTaskDebug(items[0]!), /score 11: B \[proj\]/);
});

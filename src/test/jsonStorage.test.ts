import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { JsonStorage } from "../storage/json/jsonStorage.js";

test("writes, reads, and deduplicates completed events", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "gtd-analytics-"));
  const storage = new JsonStorage(dir);

  await storage.saveCompletedEvents([
    {
      id: "same",
      title: "task",
      completedAt: "2026-06-01T00:00:00.000Z",
      source: "manual",
    },
    {
      id: "same",
      title: "task",
      completedAt: "2026-06-01T00:00:00.000Z",
      source: "manual",
    },
  ]);

  const events = await storage.listCompletedEvents();
  assert.equal(events.length, 1);
  assert.equal(events[0].title, "task");
});

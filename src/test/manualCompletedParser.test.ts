import assert from "node:assert/strict";
import test from "node:test";
import { parseManualCompletedText } from "../analytics/manualCompletedParser.js";
import { dateKey } from "../utils/date.js";

test("parses a single manual completed line", () => {
  const result = parseManualCompletedText("python(May 30, 16:00 - 17:30)", {
    year: 2026,
    timezone: "Europe/Moscow",
  });

  assert.equal(result.events.length, 1);
  assert.equal(result.events[0].title, "python");
  assert.equal(dateKey(new Date(result.events[0].completedAt), "Europe/Moscow"), "2026-05-30");
  assert.deepEqual(result.skippedLines, []);
});

test("parses multiple Russian and English titles", () => {
  const result = parseManualCompletedText(
    [
      "РобототехникаEV3 2.0 1-4 класс(May 30, 14:00 - 15:30)",
      "course for engineers(May 31, 10:00 - 11:30)",
    ].join("\n"),
    { year: 2026, timezone: "Europe/Moscow" },
  );

  assert.equal(result.events.length, 2);
  assert.equal(result.events[0].title, "РобототехникаEV3 2.0 1-4 класс");
  assert.equal(result.events[1].title, "course for engineers");
});

test("uses explicit year from text when present", () => {
  const result = parseManualCompletedText("task(May 30, 2025, 16:00)", {
    year: 2026,
    timezone: "Europe/Moscow",
  });

  assert.equal(dateKey(new Date(result.events[0].completedAt), "Europe/Moscow"), "2025-05-30");
});

test("skips invalid lines without breaking import", () => {
  const result = parseManualCompletedText("bad line\ntask(May 30, 16:00)", {
    year: 2026,
    timezone: "Europe/Moscow",
  });

  assert.equal(result.events.length, 1);
  assert.deepEqual(result.skippedLines, ["bad line"]);
});

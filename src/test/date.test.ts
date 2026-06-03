import assert from "node:assert/strict";
import test from "node:test";
import { utcRangeForLocalDate } from "../utils/date.js";

test("builds TickTick UTC range for Moscow local date", () => {
  const range = utcRangeForLocalDate("2026-06-02", "Europe/Moscow");

  assert.equal(range.startDate, "2026-06-01T21:00:00.000+0000");
  assert.equal(range.endDate, "2026-06-02T20:59:59.999+0000");
});

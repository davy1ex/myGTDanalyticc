import assert from "node:assert/strict";
import test from "node:test";
import { buildHeatmapDays, renderHeatmap } from "../analytics/heatmap.js";

test("builds weighted heatmap days", () => {
  const days = buildHeatmapDays({
    dateKeys: ["2026-06-01", "2026-06-02"],
    completedByDate: new Map([["2026-06-02", 2]]),
    observations: [
      {
        dateKey: "2026-06-02",
        observedAt: "2026-06-02T12:00:00.000Z",
        inboxOpenTaskCount: 5,
        inboxPenaltyPoints: 5,
        staleNextActionCount: 1,
        staleNextActionPenaltyPoints: 1,
        staleProjectCount: 2,
        staleProjectPenaltyPoints: 2,
        backlogFilterStaleCount: 3,
        backlogFilterPenaltyPoints: 4,
      },
    ],
    weights: {
      completedReward: 10,
      inboxPenalty: 1,
      staleNextActionPenalty: 2,
      staleProjectPenalty: 3,
      backlogFilterPenalty: 2,
    },
  });

  assert.equal(days[0].score, 0);
  assert.equal(days[0].observed, false);
  assert.equal(days[1].score, 7);
  assert.equal(days[1].rawScore, 7);
  assert.equal(days[1].rewardPoints, 20);
  assert.equal(days[1].penaltyPoints, 13);
  assert.equal(days[1].backlogFilterStaleCount, 3);
  assert.equal(days[1].level, 4);
});

test("renders heatmap glyphs and components", () => {
  const text = renderHeatmap([
    {
      dateKey: "2026-06-02",
      score: 10,
      rawScore: 10,
      level: 4,
      completedCount: 1,
      inboxOpenTaskCount: 2,
      staleNextActionCount: 3,
      staleProjectCount: 4,
      backlogFilterStaleCount: 5,
      backlogFilterStaleTasks: [
        {
          title: "Backlog task",
          projectName: "proj",
          daysSinceModified: 8,
          staleScore: 5,
          modifiedAt: "2026-05-25T10:00:00.000Z",
        },
      ],
      rewardPoints: 10,
      penaltyPoints: 5,
      observed: true,
    },
  ]);

  assert.match(text, /█/);
  assert.match(
    text,
    /done:1, inbox:2, next stale:3, project stale:4, backlog stale:5, \+10\/-5, raw:10/,
  );
  assert.match(text, /→ backlog: score 5: Backlog task \[proj\]/);
});

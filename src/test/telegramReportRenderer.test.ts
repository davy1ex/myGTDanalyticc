import assert from "node:assert/strict";
import test from "node:test";
import { rawScoreToHeatCell, rawScoreToHeatLevel } from "../analytics/heatmap.js";
import {
  escapeTelegramHtml,
  renderTelegramDailyReport,
  renderTelegramHelpMessage,
  renderWeekMetricsTable,
} from "../delivery/telegramReportRenderer.js";

test("escapeTelegramHtml escapes reserved characters", () => {
  assert.equal(escapeTelegramHtml("a & b < c > d"), "a &amp; b &lt; c &gt; d");
});

test("rawScoreToHeatLevel uses fixed signed buckets", () => {
  assert.equal(rawScoreToHeatLevel(-284), 0);
  assert.equal(rawScoreToHeatLevel(-150), 1);
  assert.equal(rawScoreToHeatLevel(-50), 2);
  assert.equal(rawScoreToHeatLevel(10), 3);
  assert.equal(rawScoreToHeatLevel(63), 4);
});

test("rawScoreToHeatCell renders GitHub-style density blocks", () => {
  assert.equal(rawScoreToHeatCell(-284), "......");
  assert.equal(rawScoreToHeatCell(63), "######");
  assert.equal(rawScoreToHeatCell(-50), "##....");
});

test("renderWeekMetricsTable uses fixed-width ASCII rows", () => {
  const table = renderWeekMetricsTable([
    {
      dateKey: "2026-06-02",
      score: 0,
      rawScore: -284,
      level: 0,
      completedCount: 0,
      inboxOpenTaskCount: 27,
      staleNextActionCount: 3,
      staleProjectCount: 4,
      backlogFilterStaleCount: 7,
      rewardPoints: 0,
      penaltyPoints: 284,
      observed: true,
    },
    {
      dateKey: "2026-06-03",
      score: 63,
      rawScore: 63,
      level: 4,
      completedCount: 7,
      inboxOpenTaskCount: 1,
      staleNextActionCount: 0,
      staleProjectCount: 1,
      backlogFilterStaleCount: 1,
      rewardPoints: 70,
      penaltyPoints: 7,
      observed: true,
    },
  ]);

  const lines = table.split("\n");
  assert.equal(lines.length, 7);
  const widths = new Set(lines.map((line) => line.length));
  assert.equal(widths.size, 1, `uneven lines: ${[...widths].join(", ")}`);
  assert.equal(lines[0], "date   06-02  06-03");
  assert.equal(lines[1], "map   ...... ######");
  assert.equal(lines[6], "raw     -284    +63");
  assert.doesNotMatch(table, /[□░▒▓█]/);
});

test("renderTelegramDailyReport uses HTML table without emoji noise", () => {
  const text = renderTelegramDailyReport({
    today: "2026-06-03",
    confession: "сегодня <ok>",
    todayMetrics: {
      dateKey: "2026-06-03",
      score: 63,
      rawScore: 63,
      level: 4,
      completedCount: 7,
      inboxOpenTaskCount: 1,
      staleNextActionCount: 0,
      staleProjectCount: 1,
      backlogFilterStaleCount: 1,
      rewardPoints: 70,
      penaltyPoints: 7,
      observed: true,
    },
    completedToday: 7,
    observation: {
      dateKey: "2026-06-03",
      observedAt: "2026-06-03T12:00:00.000Z",
      inboxOpenTaskCount: 1,
      inboxPenaltyPoints: 1,
      staleNextActionCount: 0,
      staleNextActionPenaltyPoints: 0,
      staleProjectCount: 1,
      staleProjectPenaltyPoints: 1,
      backlogFilterStaleCount: 1,
      backlogFilterPenaltyPoints: 1,
      backlogFilterStaleTasks: [
        {
          title: "Задача в беклоге",
          projectName: "next_action",
          daysSinceModified: 6,
          staleScore: 3,
          modifiedAt: "2026-05-28T10:00:00.000Z",
        },
      ],
    },
    days: [
      {
        dateKey: "2026-06-02",
        score: 0,
        rawScore: -284,
        level: 0,
        completedCount: 0,
        inboxOpenTaskCount: 27,
        staleNextActionCount: 3,
        staleProjectCount: 4,
        backlogFilterStaleCount: 7,
        rewardPoints: 0,
        penaltyPoints: 284,
        observed: true,
      },
      {
        dateKey: "2026-06-03",
        score: 63,
        rawScore: 63,
        level: 4,
        completedCount: 7,
        inboxOpenTaskCount: 1,
        staleNextActionCount: 0,
        staleProjectCount: 1,
        backlogFilterStaleCount: 1,
        rewardPoints: 70,
        penaltyPoints: 7,
        observed: true,
      },
    ],
  });

  assert.match(text, /<b>TickTick · 2026-06-03<\/b>/);
  assert.doesNotMatch(text, /🦜|🟩|🟢|🔍|<span class="tg-spoiler">|[□░▒▓█]/);
  assert.match(text, /попугаи <b>63<\/b>/);
  assert.match(text, /score 3: Задача в беклоге/);
  assert.match(text, /<pre>[\s\S]*date[\s\S]*map[\s\S]*######[\s\S]*<\/pre>/);
});

test("renderTelegramHelpMessage is HTML", () => {
  assert.match(renderTelegramHelpMessage(), /<b>Команды<\/b>/);
});

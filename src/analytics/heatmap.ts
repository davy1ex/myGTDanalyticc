import type { DailyMetricsObservation, HeatmapDay } from "../types.js";
import { formatStaleTaskDebug } from "./staleness.js";

export function buildHeatmapDays(input: {
  dateKeys: string[];
  completedByDate: Map<string, number>;
  observations: DailyMetricsObservation[];
  weights: {
    completedReward: number;
    inboxPenalty: number;
    staleNextActionPenalty: number;
    staleProjectPenalty: number;
    backlogFilterPenalty: number;
  };
}): HeatmapDay[] {
  const observationsByDate = new Map(
    input.observations.map((observation) => [observation.dateKey, observation]),
  );
  const rawDays = input.dateKeys.map((dateKey) => {
    const observation = observationsByDate.get(dateKey);
    const completedCount = input.completedByDate.get(dateKey) ?? 0;
    const inboxOpenTaskCount = observation?.inboxOpenTaskCount ?? 0;
    const staleNextActionCount = observation?.staleNextActionCount ?? 0;
    const staleProjectCount = observation?.staleProjectCount ?? 0;
    const backlogFilterStaleCount = observation?.backlogFilterStaleCount ?? 0;
    const backlogFilterStaleTasks = observation?.backlogFilterStaleTasks;
    const rewardPoints = completedCount * input.weights.completedReward;
    const backlogPenaltySource =
      observation?.backlogFilterPenaltyPoints ??
      (observation?.staleNextActionPenaltyPoints ?? staleNextActionCount) +
        (observation?.staleProjectPenaltyPoints ?? staleProjectCount);
    const penaltyPoints =
      (observation?.inboxPenaltyPoints ?? inboxOpenTaskCount) *
        input.weights.inboxPenalty +
      backlogPenaltySource * input.weights.backlogFilterPenalty;
    const rawScore = rewardPoints - penaltyPoints;
    const score = Math.max(0, rawScore);

    return {
      dateKey,
      score,
      rawScore,
      level: 0,
      completedCount,
      inboxOpenTaskCount,
      staleNextActionCount,
      staleProjectCount,
      backlogFilterStaleCount,
      backlogFilterStaleTasks,
      rewardPoints,
      penaltyPoints,
      observed: Boolean(observation),
    };
  });
  const maxScore = Math.max(0, ...rawDays.map((day) => day.score));

  return rawDays.map((day) => ({
    ...day,
    level: scoreToLevel(day.score, maxScore),
  }));
}

export function renderHeatmap(days: HeatmapDay[]): string {
  const cells = days.map((day) => levelGlyph(day.level)).join(" ");
  const labels = days.map((day) => day.dateKey.slice(5)).join(" ");
  const lines = ["Heatmap за 7 дней", labels, cells, ""];

  for (const day of days) {
    const observedNote = day.observed ? "" : " observation:нет";
    lines.push(
      `${day.dateKey}: ${day.score} попугаев ` +
        `(done:${day.completedCount}, inbox:${day.inboxOpenTaskCount}, ` +
        `next stale:${day.staleNextActionCount}, project stale:${day.staleProjectCount}, ` +
        `backlog stale:${day.backlogFilterStaleCount}, ` +
        `+${day.rewardPoints}/-${day.penaltyPoints}, raw:${day.rawScore})` +
        observedNote,
    );
    if (day.backlogFilterStaleCount > 0) {
      if (day.backlogFilterStaleTasks && day.backlogFilterStaleTasks.length > 0) {
        for (const task of day.backlogFilterStaleTasks) {
          lines.push(`  → backlog: ${formatStaleTaskDebug(task)}`);
        }
      } else {
        lines.push("  → backlog: детали не сохранены (переснимите metrics)");
      }
    }
  }

  return lines.join("\n");
}

export const HEAT_GLYPHS = ["□", "░", "▒", "▓", "█"] as const;

/** Fixed buckets from signed raw score (not clamped «попугаи»). */
export function rawScoreToHeatLevel(rawScore: number): number {
  if (rawScore >= 40) {
    return 4;
  }
  if (rawScore >= 0) {
    return 3;
  }
  if (rawScore >= -100) {
    return 2;
  }
  if (rawScore >= -200) {
    return 1;
  }
  return 0;
}

export function rawScoreToHeatGlyph(rawScore: number): string {
  return HEAT_GLYPHS[rawScoreToHeatLevel(rawScore)] ?? "□";
}

/** ASCII block for Telegram &lt;pre&gt; (GitHub-style density, fixed width). */
export function rawScoreToHeatCell(rawScore: number, width = 6): string {
  const level = rawScoreToHeatLevel(rawScore);
  const filledByLevel = [0, 1, 2, 4, 6];
  const filled = filledByLevel[level] ?? 0;
  return "#".repeat(filled).padEnd(width, ".");
}

function scoreToLevel(score: number, maxScore: number): number {
  if (score <= 0 || maxScore <= 0) {
    return 0;
  }

  return Math.max(1, Math.ceil((score / maxScore) * 4));
}

function levelGlyph(level: number): string {
  return HEAT_GLYPHS[level] ?? "□";
}

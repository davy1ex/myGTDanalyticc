import type { CompletedTaskEvent, ProductivityReport } from "../types.js";
import { dateKey, yesterdayKey } from "../utils/date.js";

export function buildProductivityReport(
  events: CompletedTaskEvent[],
  options: { now: Date; timezone: string; hasEnoughHistory: boolean },
): ProductivityReport {
  const key = yesterdayKey(options.now, options.timezone);
  const tasks = events.filter(
    (event) => dateKey(new Date(event.completedAt), options.timezone) === key,
  );

  return {
    dateKey: key,
    completedCount: tasks.length,
    tasks,
    hasEnoughHistory: options.hasEnoughHistory,
  };
}

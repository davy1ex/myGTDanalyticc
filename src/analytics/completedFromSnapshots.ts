import { createHash } from "node:crypto";
import type { CompletedTaskEvent, TaskSnapshot } from "../types.js";

export function detectCompletedEventsFromSnapshots(
  previous: TaskSnapshot | undefined,
  current: TaskSnapshot,
  options: { failedProjectIds?: string[] } = {},
): CompletedTaskEvent[] {
  const failedProjectIds = new Set(options.failedProjectIds ?? []);

  if (!previous) {
    return current.tasks
      .filter((task) => task.isCompleted && task.completedAt)
      .map((task) => toCompletedEvent(task.id, task.title, task.completedAt!, task));
  }

  const currentById = new Map(current.tasks.map((task) => [task.id, task]));
  const events: CompletedTaskEvent[] = [];

  for (const previousTask of previous.tasks) {
    const currentTask = currentById.get(previousTask.id);
    if (!currentTask) {
      if (previousTask.projectId && failedProjectIds.has(previousTask.projectId)) {
        continue;
      }

      events.push(
        toCompletedEvent(
          previousTask.id,
          previousTask.title,
          current.capturedAt,
          previousTask,
        ),
      );
      continue;
    }

    if (!previousTask.isCompleted && currentTask.isCompleted) {
      events.push(
        toCompletedEvent(
          currentTask.id,
          currentTask.title,
          currentTask.completedAt ?? current.capturedAt,
          currentTask,
        ),
      );
    }
  }

  return events;
}

function toCompletedEvent(
  taskId: string,
  title: string,
  completedAt: string,
  raw: unknown,
): CompletedTaskEvent {
  const id = createHash("sha256")
    .update(`${taskId}|${completedAt}|ticktick`)
    .digest("hex");

  return {
    id,
    taskId,
    title,
    completedAt,
    source: "ticktick",
    raw,
  };
}

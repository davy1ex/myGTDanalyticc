import type {
  NormalizedTask,
  StaleProjectReportItem,
  StaleTaskReportItem,
  StalenessReport,
  TickTickProjectInfo,
} from "../types.js";

const DAY_MS = 24 * 60 * 60 * 1000;

export function buildStalenessReport(input: {
  now: Date;
  nextActionProject?: TickTickProjectInfo;
  nextActionTasks: NormalizedTask[];
  projectFolderName?: string;
  projects: Array<{
    project: TickTickProjectInfo;
    openTasks: NormalizedTask[];
    completedTasks: NormalizedTask[];
  }>;
  backlogFilterTasks?: Array<{ task: NormalizedTask; projectName?: string }>;
  errors?: string[];
  staleAfterDays?: number;
  backlogTag?: string;
}): StalenessReport {
  const staleAfterDays = input.staleAfterDays ?? 7;
  const backlogTag = normalizeTag(input.backlogTag);
  const nextActionStaleTasks = input.nextActionTasks
    .filter((task) => !task.isCompleted)
    .filter((task) => !backlogTag || hasTag(task, backlogTag))
    .map((task) => toStaleTask(task, input.now))
    .filter((task) => task.daysSinceModified > staleAfterDays)
    .sort((left, right) => right.daysSinceModified - left.daysSinceModified);

  const staleProjects = input.projects
    .map(({ project, openTasks, completedTasks }) =>
      toStaleProject(
        project,
        [...openTasks, ...completedTasks],
        input.now,
        staleAfterDays,
        backlogTag,
      ),
    )
    .filter((project): project is StaleProjectReportItem => project !== undefined)
    .sort((left, right) => right.staleScore - left.staleScore);
  const backlogFilterStaleTasks = buildStaleBacklogTaskItems(
    input.backlogFilterTasks ?? [],
    input.now,
    3,
  );

  return {
    nextActionProjectName: input.nextActionProject?.name,
    nextActionStaleTasks,
    projectFolderName: input.projectFolderName,
    staleProjects,
    backlogFilterName: input.backlogFilterTasks ? "беклог всё" : undefined,
    backlogFilterStaleTasks,
    errors: input.errors ?? [],
  };
}

export function existedBy(task: NormalizedTask, date: Date): boolean {
  const createdAt = task.createdAt ? new Date(task.createdAt) : undefined;
  return !createdAt || createdAt.getTime() <= date.getTime();
}

export function taskAgePenalty(
  task: NormalizedTask,
  asOf: Date,
  freeDays: number,
): number {
  const date = new Date(task.modifiedAt ?? task.createdAt ?? asOf);
  if (Number.isNaN(date.getTime()) || date.getTime() > asOf.getTime()) {
    return 0;
  }

  const ageDays = Math.floor(
    (asOf.getTime() - date.getTime()) / DAY_MS,
  );
  return Math.max(0, ageDays - freeDays);
}

export function wasStaleOn(
  task: NormalizedTask,
  asOf: Date,
  freeDays: number,
): boolean {
  return existedBy(task, asOf) && taskAgePenalty(task, asOf, freeDays) > 0;
}

export function buildStaleBacklogTaskItems(
  backlogTasks: Array<{ task: NormalizedTask; projectName?: string }>,
  asOf: Date,
  freeDays = 3,
): StaleTaskReportItem[] {
  return backlogTasks
    .filter(({ task }) => wasStaleOn(task, asOf, freeDays))
    .map(({ task, projectName }) => toStaleTask(task, asOf, projectName, freeDays))
    .sort((left, right) => right.staleScore - left.staleScore);
}

export function formatStaleTaskDebug(task: StaleTaskReportItem): string {
  const project = task.projectName ? ` [${task.projectName}]` : "";
  const modified = task.modifiedAt
    ? `, mod ${task.modifiedAt.slice(0, 10)}`
    : "";
  return `score ${task.staleScore}: ${task.title}${project} (${task.daysSinceModified}д${modified})`;
}

function toStaleTask(
  task: NormalizedTask,
  now: Date,
  projectName?: string,
  freeDays = 0,
): StaleTaskReportItem {
  const modifiedAt = task.modifiedAt ?? task.createdAt;
  const daysSinceModified = modifiedAt ? daysBetween(modifiedAt, now) : 9999;
  return {
    title: task.title,
    projectName,
    daysSinceModified,
    staleScore: Math.max(0, daysSinceModified - freeDays),
    modifiedAt,
  };
}

function toStaleProject(
  project: TickTickProjectInfo,
  tasks: NormalizedTask[],
  now: Date,
  staleAfterDays: number,
  backlogTag?: string,
): StaleProjectReportItem | undefined {
  if (backlogTag && !tasks.some((task) => hasTag(task, backlogTag))) {
    return undefined;
  }

  const lastActivityAt = tasks
    .flatMap((task) => [task.modifiedAt, task.createdAt, task.completedAt])
    .concat(project.modifiedAt, project.createdAt)
    .filter((value): value is string => Boolean(value))
    .sort()
    .at(-1);
  const daysWithoutProgress = lastActivityAt
    ? daysBetween(lastActivityAt, now)
    : 0;
  const staleScore = Math.max(0, daysWithoutProgress - staleAfterDays);

  if (staleScore <= 0) {
    return undefined;
  }

  return {
    name: project.name,
    daysWithoutProgress,
    staleScore,
    lastActivityAt,
  };
}

function hasTag(task: NormalizedTask, normalizedTag: string): boolean {
  return (task.tags ?? []).some((tag) => normalizeTag(tag) === normalizedTag);
}

function normalizeTag(tag: string | undefined): string | undefined {
  if (!tag) {
    return undefined;
  }

  return tag.trim().replace(/^#/, "").toLowerCase();
}

function daysBetween(isoDate: string, now: Date): number {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) {
    return 9999;
  }

  return Math.max(0, Math.floor((now.getTime() - date.getTime()) / DAY_MS));
}

#!/usr/bin/env node
import { readFile } from "node:fs/promises";
import { detectCompletedEventsFromSnapshots } from "./analytics/completedFromSnapshots.js";
import { buildHeatmapDays, renderHeatmap } from "./analytics/heatmap.js";
import { parseManualCompletedText } from "./analytics/manualCompletedParser.js";
import { buildProductivityReport } from "./analytics/productivity.js";
import {
  buildStalenessReport,
  buildStaleBacklogTaskItems,
  existedBy,
  taskAgePenalty,
  wasStaleOn,
} from "./analytics/staleness.js";
import { loadAppConfig, saveAuthConfig } from "./config/appConfig.js";
import { TextReportRenderer } from "./delivery/textReportRenderer.js";
import {
  renderTelegramDailyReport,
  renderTelegramHelpMessage,
} from "./delivery/telegramReportRenderer.js";
import {
  buildAuthorizeUrl,
  exchangeCodeForTokens,
  TickTickApiError,
  TickTickClient,
} from "./providers/ticktick/ticktickClient.js";
import { JsonStorage } from "./storage/json/jsonStorage.js";
import type {
  AppConfig,
  CompletedTaskEvent,
  DailyMetricsObservation,
  NormalizedTask,
  TaskSnapshot,
  TickTickProjectInfo,
} from "./types.js";
import {
  dateKey,
  formatTickTickDate,
  utcRangeForLocalDate,
  yesterdayKey,
} from "./utils/date.js";

const storage = new JsonStorage();

async function main(argv: string[]): Promise<void> {
  const [command, ...args] = argv;

  switch (command) {
    case "auth:init":
      await authInit(args);
      break;
    case "sync":
      await syncTickTick(args);
      break;
    case "import:completed-text":
      await importCompletedText(args);
      break;
    case "completed:recent":
      await completedRecent(args);
      break;
    case "projects:list":
      await projectsList(args);
      break;
    case "metrics:capture-yesterday":
      await metricsCaptureYesterday();
      break;
    case "telegram:send-daily":
      await telegramSendDaily();
      break;
    case "worker:daily":
      await workerDaily();
      break;
    case "heatmap:7days":
      await heatmap7Days(args);
      break;
    case "report:yesterday":
      await reportYesterday();
      break;
    case "report:today":
      await reportToday();
      break;
    default:
      printHelp();
      process.exitCode = command ? 1 : 0;
  }
}

async function authInit(args: string[]): Promise<void> {
  await storage.ensure();
  const config = await loadAppConfig(storage);
  await saveAuthConfig(storage, config);

  console.log("Open this URL and authorize TickTick:");
  console.log(buildAuthorizeUrl(config));

  const code = getArg(args, "--code");
  if (!code) {
    console.log("");
    console.log("Then run again with: auth:init --code OAUTH_CODE");
    return;
  }

  const tokens = await exchangeCodeForTokens(config, code);
  await storage.writeTokens(tokens);
  console.log("TickTick OAuth tokens saved to data/tokens.json");
}

async function syncTickTick(args: string[]): Promise<void> {
  await storage.ensure();
  const tokens = await storage.readTokens();
  if (!tokens) {
    throw new Error("No tokens found. Run auth:init first.");
  }

  const showFailures = hasFlag(args, "--show-failures");
  const concurrency = getNumberArg(args, "--concurrency", 1);
  const delayMs = getNumberArg(args, "--delay-ms", 500);
  if (hasFlag(args, "--recent-limit")) {
    console.log(
      "Note: --recent-limit is ignored. Official TickTick Open API does not expose a recent completed-tasks feed.",
    );
  }

  const client = new TickTickClient(tokens);
  const projects = await client.listProjects();
  const results = await mapLimit(projects, concurrency, async (project) => {
      try {
        return {
          project,
          tasks: await client.getProjectData(project.id),
          error: undefined,
        };
      } catch (error) {
        return {
          project,
          tasks: [],
          error,
        };
      } finally {
        if (delayMs > 0) {
          await sleep(delayMs);
        }
      }
    });
  const failed = results.filter((result) => result.error);
  const tasks = results.flatMap((result) => result.tasks);

  const snapshots = await storage.listSnapshots();
  const failedProjectIds = failed.map((result) => result.project.id);
  const snapshot: TaskSnapshot = {
    id: snapshotId(new Date()),
    capturedAt: new Date().toISOString(),
    tasks,
    failedProjectIds,
  };
  const completed = detectCompletedEventsFromSnapshots(
    snapshots.at(-1),
    snapshot,
    { failedProjectIds },
  );

  const existing = await storage.listCompletedEvents();
  await storage.writeSnapshot(snapshot);
  await storage.saveCompletedEvents([...existing, ...completed]);

  console.log(
    `Synced active snapshot: ${tasks.length} tasks from ${projects.length - failed.length}/${projects.length} projects.`,
  );
  console.log(`Request pace: concurrency=${concurrency}, delay-ms=${delayMs}.`);
  console.log(`Detected ${completed.length} newly completed tasks by comparing snapshots.`);
  if (snapshots.length === 0) {
    console.log(
      "First sync is a baseline only: official TickTick Open API does not provide a recent completed-tasks feed.",
    );
  }

  if (failed.length > 0 && !showFailures) {
    console.log(
      `Skipped ${failed.length} projects after TickTick API errors. Re-run with --show-failures to list them.`,
    );
  }

  if (failed.length > 0 && showFailures) {
    console.log("");
    console.log(`Skipped TickTick projects (${failed.length} total):`);
    for (const result of failed) {
      const error = result.error;
      const details =
        error instanceof TickTickApiError
          ? `${error.status} ${error.path}`
          : error instanceof Error
            ? error.message
            : String(error);
      console.log(`- ${result.project.name} (${result.project.id}): ${details}`);
    }
  }
}

async function importCompletedText(args: string[]): Promise<void> {
  await storage.ensure();
  const config = await loadAppConfig(storage);
  const year = Number(getArg(args, "--year") ?? new Date().getFullYear());
  const inputPath = getArg(args, "--file");
  const input = inputPath
    ? await readFile(inputPath, "utf8")
    : await readStdin();

  const result = parseManualCompletedText(input, {
    year,
    timezone: config.timezone,
  });
  const existing = await storage.listCompletedEvents();
  await storage.saveCompletedEvents([...existing, ...result.events]);

  console.log(`Imported ${result.events.length} completed tasks.`);
  if (result.skippedLines.length > 0) {
    console.log(`Skipped ${result.skippedLines.length} lines:`);
    for (const line of result.skippedLines) {
      console.log(`- ${line}`);
    }
  }
}

async function reportYesterday(): Promise<void> {
  const config = await loadAppConfig(storage);
  const events = await loadYesterdayCompletedEvents(config.timezone);
  const inbox = await loadInboxSummary(config);
  const staleness = await loadStalenessReport(config);
  const snapshots = await storage.listSnapshots();
  const hasManualData = events.some((event) => event.source === "manual");
  const hasTickTickData = events.some((event) => event.source === "ticktick");
  const hasEnoughHistory = hasTickTickData || hasManualData || snapshots.length >= 2;
  const report = buildProductivityReport(events, {
    now: new Date(),
    timezone: config.timezone,
    hasEnoughHistory,
  });

  report.inboxOpenTaskCount = inbox.openTaskCount;
  report.inboxProjectName = inbox.projectName;
  report.inboxError = inbox.error;
  report.staleness = staleness;

  console.log(new TextReportRenderer().render(report));
}

async function reportToday(): Promise<void> {
  const config = await loadAppConfig(storage);
  console.log(await buildDailyTelegramMessage(config, { persistToday: false }));
}

async function heatmap7Days(args: string[]): Promise<void> {
  const config = await loadAppConfig(storage);
  const dateKeys = lastLocalDateKeys(7, config.timezone);
  const todayKey = dateKey(new Date(), config.timezone);
  const todayObservation = await captureMetricsObservation(config, todayKey);
  const completedByDate = await loadCompletedCountsByDate(dateKeys, config.timezone);
  const storedObservations = await storage.listDailyMetrics();
  const historicalObservations = storedObservations.filter(
    (observation) => observation.dateKey !== todayKey,
  );
  const observations = hasFlag(args, "--backfill")
    ? await backfillMissingObservations(config, dateKeys, storedObservations)
    : [...historicalObservations, todayObservation];
  const days = buildHeatmapDays({
    dateKeys,
    completedByDate,
    observations,
    weights: {
      completedReward: config.heatmapCompletedReward,
      inboxPenalty: config.heatmapInboxPenalty,
      staleNextActionPenalty: config.heatmapStaleNextActionPenalty,
      staleProjectPenalty: config.heatmapStaleProjectPenalty,
      backlogFilterPenalty: config.heatmapBacklogFilterPenalty,
    },
  });

  console.log(renderHeatmap(days));
}

async function metricsCaptureYesterday(): Promise<void> {
  const config = await loadAppConfig(storage);
  const key = yesterdayKey(new Date(), config.timezone);
  const observation = await captureMetricsObservation(config, key);
  await storage.saveDailyMetric(observation);
  console.log(
    `Captured metrics for ${key}: inbox=${observation.inboxOpenTaskCount}, ` +
      `backlog stale=${observation.backlogFilterStaleCount}.`,
  );
}

async function telegramSendDaily(): Promise<void> {
  const config = await loadAppConfig(storage);
  const message = await buildDailyTelegramMessage(config, { persistToday: true });
  await sendTelegramMessage(config, message);
  console.log("Daily Telegram report sent.");
}

async function workerDaily(): Promise<void> {
  const config = await loadAppConfig(storage);
  console.log(
    `Daily worker started. Schedule: ${config.dailyReportTime} ${config.timezone}.`,
  );

  let lastRunDateKey: string | undefined;
  let telegramOffset = 0;
  while (true) {
    const now = new Date();
    const today = dateKey(now, config.timezone);
    if (shouldRunDailyJob(now, config) && lastRunDateKey !== today) {
      try {
        const message = await buildDailyTelegramMessage(config, {
          persistToday: true,
        });
        await sendTelegramMessage(config, message);
        lastRunDateKey = today;
        console.log(`Daily report sent for ${today}.`);
      } catch (error) {
        console.error(
          `Daily worker failed: ${error instanceof Error ? error.message : error}`,
        );
      }
    }

    telegramOffset = await pollTelegramCommands(config, telegramOffset);
    await sleep(60 * 1000);
  }
}

async function completedRecent(args: string[]): Promise<void> {
  const limit = getNumberArg(args, "--limit", 50);
  const days = getNumberArg(args, "--days", 30);
  const tokens = await storage.readTokens();
  if (!tokens) {
    throw new Error("No tokens found. Run auth:init first.");
  }

  const client = new TickTickClient(tokens);
  const end = new Date();
  const start = new Date(end.getTime() - days * 24 * 60 * 60 * 1000);
  const tasks = await client.listCompletedTasks({
    startDate: formatTickTickDate(start),
    endDate: formatTickTickDate(end),
  });
  const events = tasks
    .filter((task) => task.completedAt)
    .map(tickTickTaskToCompletedEvent)
    .sort((left, right) => right.completedAt.localeCompare(left.completedAt))
    .slice(0, limit);
  const existing = await storage.listCompletedEvents();
  await storage.saveCompletedEvents([...existing, ...events]);

  console.log(`Fetched ${events.length} recently completed tasks from TickTick.`);
  for (const event of events) {
    console.log(`- ${event.completedAt}: ${event.title}`);
  }
}

async function projectsList(args: string[]): Promise<void> {
  const filter = getArg(args, "--filter")?.toLowerCase();
  const tokens = await storage.readTokens();
  if (!tokens) {
    throw new Error("No tokens found. Run auth:init first.");
  }

  const client = new TickTickClient(tokens);
  const projects = await client.listProjects();
  const filtered = filter
    ? projects.filter(
        (project) =>
          project.id.toLowerCase().includes(filter) ||
          project.name.toLowerCase().includes(filter),
      )
    : projects;

  for (const project of filtered) {
    const group = project.groupId ? `\tgroup:${project.groupId}` : "";
    console.log(`${project.id}\t${project.name}${group}`);
  }
  console.log(`Listed ${filtered.length}/${projects.length} projects.`);
}

async function loadYesterdayCompletedEvents(
  timezone: string,
): Promise<CompletedTaskEvent[]> {
  const existing = await storage.listCompletedEvents();
  const tokens = await storage.readTokens();
  if (!tokens) {
    return existing;
  }

  const client = new TickTickClient(tokens);
  const range = utcRangeForLocalDate(yesterdayKey(new Date(), timezone), timezone);
  const tasks = await client.listCompletedTasks(range);
  const fetched = tasks
    .filter((task) => task.completedAt)
    .map(tickTickTaskToCompletedEvent);
  await storage.saveCompletedEvents([...existing, ...fetched]);
  return [...existing, ...fetched];
}

async function loadInboxSummary(config: AppConfig): Promise<{
  openTaskCount?: number;
  penaltyPoints?: number;
  projectName?: string;
  error?: string;
}> {
  const tokens = await storage.readTokens();
  if (!tokens) {
    return { error: "нет OAuth-токена TickTick" };
  }

  const client = new TickTickClient(tokens);

  try {
    const projects = await client.listProjects();
    const inboxProject = findInboxProject(projects, config.ticktickInboxProjectId);
    if (!inboxProject) {
      const knownProjectIds = new Set(projects.map((project) => project.id));
      const openTasks = await client.filterTasks({ status: [0] });
      const hiddenInboxTasks = openTasks.filter(
        (task) => task.projectId && !knownProjectIds.has(task.projectId),
      );

      if (hiddenInboxTasks.length > 0) {
        return {
          openTaskCount: hiddenInboxTasks.length,
          penaltyPoints: calculateTaskAgePenalty(hiddenInboxTasks, new Date(), 0),
          projectName: `hidden:${hiddenInboxTasks[0].projectId}`,
        };
      }

      return { error: "проект не найден; укажи TICKTICK_INBOX_PROJECT_ID в .env" };
    }

    const tasks = await client.getProjectData(inboxProject.id);
    const openTasks = tasks.filter((task) => !task.isCompleted);
    return {
      openTaskCount: openTasks.length,
      penaltyPoints: calculateTaskAgePenalty(openTasks, new Date(), 0),
      projectName: inboxProject.name,
    };
  } catch (error) {
    return {
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

async function loadInboxTasks(config: AppConfig): Promise<NormalizedTask[]> {
  const tokens = await storage.readTokens();
  if (!tokens) {
    return [];
  }

  const client = new TickTickClient(tokens);
  const projects = await client.listProjects();
  const inboxProject = findInboxProject(projects, config.ticktickInboxProjectId);
  if (inboxProject) {
    return (await client.getProjectData(inboxProject.id)).filter(
      (task) => !task.isCompleted,
    );
  }

  const knownProjectIds = new Set(projects.map((project) => project.id));
  const openTasks = await client.filterTasks({ status: [0] });
  return openTasks.filter(
    (task) => task.projectId && !knownProjectIds.has(task.projectId),
  );
}

async function backfillMissingObservations(
  config: AppConfig,
  dateKeys: string[],
  stored: DailyMetricsObservation[],
): Promise<DailyMetricsObservation[]> {
  const storedByDate = new Map(stored.map((item) => [item.dateKey, item]));
  const missingDateKeys = dateKeys.filter((key) => !storedByDate.has(key));
  if (missingDateKeys.length === 0) {
    return stored;
  }

  const inboxTasks = await loadInboxTasks(config);
  const backlogTasks = await loadCurrentBacklogFilterTasks(config);
  const backfilled = missingDateKeys.map((key) =>
    buildBackfilledObservation(config, key, inboxTasks, backlogTasks),
  );

  return [...stored, ...backfilled];
}

async function loadCurrentBacklogFilterTasks(
  config: AppConfig,
): Promise<Array<{ task: NormalizedTask; projectId?: string; projectName?: string }>> {
  const tokens = await storage.readTokens();
  if (!tokens) {
    return [];
  }

  const client = new TickTickClient(tokens);
  const projects = await client.listProjects();
  const nextActionProject = findProjectByIdOrName(
    projects,
    config.ticktickNextActionProjectId,
    "next_action",
  );
  const projectTargets = findProjectFolderTargets(projects, config);

  return loadBacklogFilterTasks(
    client,
    [nextActionProject, ...projectTargets].filter(
      (project): project is TickTickProjectInfo => Boolean(project),
    ),
    config.heatmapBacklogTag,
    [],
  );
}

function buildBackfilledObservation(
  config: AppConfig,
  key: string,
  inboxTasks: NormalizedTask[],
  backlogTasks: Array<{ task: NormalizedTask; projectId?: string; projectName?: string }>,
): DailyMetricsObservation {
  const dayEnd = localDayEnd(key, config.timezone);
  const existingInboxTasks = inboxTasks.filter((task) =>
    existedBy(task, dayEnd),
  );
  const staleBacklogEntries = backlogTasks.filter(({ task }) =>
    wasStaleOn(task, dayEnd, 3),
  );
  const staleBacklogTaskItems = buildStaleBacklogTaskItems(
    staleBacklogEntries,
    dayEnd,
    3,
  );

  return {
    dateKey: key,
    observedAt: new Date().toISOString(),
    inboxOpenTaskCount: existingInboxTasks.length,
    inboxPenaltyPoints: calculateTaskAgePenalty(existingInboxTasks, dayEnd, 0),
    staleNextActionCount: staleBacklogEntries.filter(({ projectId }) =>
      isNextActionProject(projectId, config),
    ).length,
    staleNextActionPenaltyPoints: staleBacklogEntries
      .filter(({ projectId }) => isNextActionProject(projectId, config))
      .reduce((sum, { task }) => sum + taskAgePenalty(task, dayEnd, 3), 0),
    staleProjectCount: countDistinct(
      staleBacklogEntries
        .filter(({ projectId }) => !isNextActionProject(projectId, config))
        .map(({ projectName }) => projectName)
        .filter((name): name is string => Boolean(name)),
    ),
    staleProjectPenaltyPoints: 0,
    backlogFilterStaleCount: staleBacklogEntries.length,
    backlogFilterPenaltyPoints: staleBacklogEntries.reduce(
      (sum, { task }) => sum + taskAgePenalty(task, dayEnd, 3),
      0,
    ),
    backlogFilterStaleTasks: staleBacklogTaskItems,
  };
}

function isNextActionProject(
  projectId: string | undefined,
  config: AppConfig,
): boolean {
  return Boolean(projectId && projectId === config.ticktickNextActionProjectId);
}

function countDistinct(values: string[]): number {
  return new Set(values).size;
}

function localDayEnd(key: string, timezone: string): Date {
  return new Date(utcRangeForLocalDate(key, timezone).endDate.replace("+0000", "Z"));
}

async function captureMetricsObservation(
  config: AppConfig,
  key: string,
): Promise<DailyMetricsObservation> {
  const inboxTasks = await loadInboxTasks(config);
  const backlogTasks = await loadCurrentBacklogFilterTasks(config);
  return buildBackfilledObservation(config, key, inboxTasks, backlogTasks);
}

async function loadCompletedCountsByDate(
  dateKeys: string[],
  timezone: string,
): Promise<Map<string, number>> {
  const tokens = await storage.readTokens();
  const counts = new Map<string, number>();
  if (!tokens) {
    return counts;
  }

  const client = new TickTickClient(tokens);
  for (const key of dateKeys) {
    const tasks = await client.listCompletedTasks(utcRangeForLocalDate(key, timezone));
    counts.set(key, tasks.length);
  }

  return counts;
}

async function buildDailyTelegramMessage(
  config: AppConfig,
  options: { persistToday: boolean },
): Promise<string> {
  const today = dateKey(new Date(), config.timezone);
  const observation = await captureMetricsObservation(config, today);
  if (options.persistToday) {
    await storage.saveDailyMetric(observation);
  }

  const dateKeys = lastLocalDateKeys(7, config.timezone);
  const completedByDate = await loadCompletedCountsByDate(dateKeys, config.timezone);
  const storedObservations = await storage.listDailyMetrics();
  const observations = [
    ...storedObservations.filter((item) => item.dateKey !== today),
    observation,
  ];
  const days = buildHeatmapDays({
    dateKeys,
    completedByDate,
    observations,
    weights: {
      completedReward: config.heatmapCompletedReward,
      inboxPenalty: config.heatmapInboxPenalty,
      staleNextActionPenalty: config.heatmapStaleNextActionPenalty,
      staleProjectPenalty: config.heatmapStaleProjectPenalty,
      backlogFilterPenalty: config.heatmapBacklogFilterPenalty,
    },
  });
  const todayMetrics = days.find((day) => day.dateKey === today);
  const completedToday = completedByDate.get(today) ?? 0;

  return renderTelegramDailyReport({
    today,
    confession: `davy1ex, ${buildConfession(todayMetrics?.rawScore ?? 0)}`,
    todayMetrics,
    completedToday,
    observation,
    days,
  });
}

function buildConfession(rawScore: number): string {
  if (rawScore > 0) {
    return "сегодня можно не каяться: TickTick выглядит живым.";
  }

  if (rawScore === 0) {
    return "сегодня нейтрально: порядок не проиграл, но и не победил.";
  }

  return "покайся перед inbox и беклогом: долги сегодня сильнее выполненных задач.";
}

async function sendTelegramMessage(
  config: AppConfig,
  text: string,
): Promise<void> {
  if (!config.telegramBotToken || !config.telegramChatId) {
    throw new Error("TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID are required");
  }

  const response = await fetch(
    `https://api.telegram.org/bot${config.telegramBotToken}/sendMessage`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: config.telegramChatId,
        text: text.slice(0, 3900),
        parse_mode: "HTML",
        disable_web_page_preview: true,
      }),
    },
  );

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Telegram sendMessage failed: ${response.status} ${body}`);
  }
}

async function pollTelegramCommands(
  config: AppConfig,
  offset: number,
): Promise<number> {
  if (!config.telegramBotToken || !config.telegramChatId) {
    return offset;
  }

  const url = new URL(
    `https://api.telegram.org/bot${config.telegramBotToken}/getUpdates`,
  );
  url.searchParams.set("timeout", "0");
  url.searchParams.set("offset", String(offset));
  url.searchParams.set("allowed_updates", JSON.stringify(["message"]));

  const response = await fetch(url);
  if (!response.ok) {
    console.error(`Telegram getUpdates failed: ${response.status}`);
    return offset;
  }

  const json = (await response.json()) as {
    ok: boolean;
    result?: TelegramUpdate[];
  };
  let nextOffset = offset;
  for (const update of json.result ?? []) {
    nextOffset = Math.max(nextOffset, update.update_id + 1);
    await handleTelegramUpdate(config, update);
  }

  return nextOffset;
}

async function handleTelegramUpdate(
  config: AppConfig,
  update: TelegramUpdate,
): Promise<void> {
  const message = update.message;
  const text = message?.text?.trim();
  const chatId = message?.chat?.id;
  if (!text || chatId === undefined) {
    return;
  }

  if (String(chatId) !== config.telegramChatId) {
    return;
  }

  const command = text.split(/\s+/)[0].split("@")[0].toLowerCase();
  if (command === "/today" || command === "/stats") {
    const response = await buildDailyTelegramMessage(config, {
      persistToday: false,
    });
    await sendTelegramMessage(config, response);
    return;
  }

  if (command === "/help" || command === "/start") {
    await sendTelegramMessage(config, renderTelegramHelpMessage());
  }
}

interface TelegramUpdate {
  update_id: number;
  message?: {
    text?: string;
    chat?: {
      id: number | string;
    };
  };
}

function shouldRunDailyJob(now: Date, config: AppConfig): boolean {
  const [hour, minute] = config.dailyReportTime.split(":").map(Number);
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: config.timezone,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(now);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));

  return Number(values.hour) === hour && Number(values.minute) === minute;
}

function findInboxProject(
  projects: Array<{ id: string; name: string }>,
  configuredProjectId?: string,
): { id: string; name: string } | undefined {
  if (configuredProjectId) {
    return projects.find((project) => project.id === configuredProjectId);
  }

  const inboxNames = new Set(["inbox", "входящие"]);
  return projects.find((project) =>
    inboxNames.has(project.name.trim().toLowerCase()),
  );
}

async function loadStalenessReport(config: AppConfig) {
  const tokens = await storage.readTokens();
  if (!tokens) {
    return buildStalenessReport({
      now: new Date(),
      nextActionTasks: [],
      projects: [],
      errors: ["Тухлость: нет OAuth-токена TickTick"],
    });
  }

  const client = new TickTickClient(tokens);
  const errors: string[] = [];
  const projects = await client.listProjects();
  const nextActionProject = findProjectByIdOrName(
    projects,
    config.ticktickNextActionProjectId,
    "next_action",
  );
  const nextActionTasks = nextActionProject
    ? await safeGetProjectTasks(client, nextActionProject, errors)
    : [];

  if (!nextActionProject) {
    errors.push("Тухлость: не найден список next_action");
  }

  const projectTargets = findProjectFolderTargets(projects, config);
  if (projectTargets.length === 0) {
    errors.push("Тухлость: не найдены проекты в TICKTICK_PROJECTS_GROUP_ID");
  }

  const completedSince = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  const completedTasks = await client.listCompletedTasks({
    projectIds: projectTargets.map((project) => project.id),
    startDate: formatTickTickDate(completedSince),
    endDate: formatTickTickDate(new Date()),
  });
  const completedByProject = groupTasksByProject(completedTasks);
  const projectRows = await Promise.all(
    projectTargets.map(async (project) => ({
      project,
      openTasks: await safeGetProjectTasks(client, project, errors),
      completedTasks: completedByProject.get(project.id) ?? [],
    })),
  );
  const backlogFilterTasks = await loadBacklogFilterTasks(
    client,
    [nextActionProject, ...projectTargets].filter(
      (project): project is TickTickProjectInfo => Boolean(project),
    ),
    config.heatmapBacklogTag,
    errors,
  );

  return buildStalenessReport({
    now: new Date(),
    nextActionProject,
    nextActionTasks,
    projectFolderName: config.ticktickProjectsGroupId
      ? `group:${config.ticktickProjectsGroupId}`
      : projectTargets[0]?.name,
    projects: projectRows,
    backlogFilterTasks,
    errors,
    backlogTag: config.heatmapBacklogTag,
  });
}

async function loadBacklogFilterTasks(
  client: TickTickClient,
  projects: TickTickProjectInfo[],
  tag: string,
  errors: string[],
): Promise<Array<{ task: NormalizedTask; projectId?: string; projectName?: string }>> {
  if (projects.length === 0) {
    return [];
  }

  try {
    const projectById = new Map(projects.map((project) => [project.id, project]));
    const tasks = await client.filterTasks({
      projectIds: projects.map((project) => project.id),
      tag: [normalizeTickTickTag(tag)],
      status: [0],
    });

    return tasks.map((task) => ({
      task,
      projectId: task.projectId,
      projectName: task.projectId
        ? projectById.get(task.projectId)?.name
        : undefined,
    }));
  } catch (error) {
    errors.push(
      `Тухлость: не удалось прочитать фильтр "беклог всё": ${
        error instanceof Error ? error.message : String(error)
      }`,
    );
    return [];
  }
}

async function safeGetProjectTasks(
  client: TickTickClient,
  project: TickTickProjectInfo,
  errors: string[],
): Promise<NormalizedTask[]> {
  try {
    return await client.getProjectData(project.id);
  } catch (error) {
    errors.push(
      `Тухлость: не удалось прочитать ${project.name}: ${
        error instanceof Error ? error.message : String(error)
      }`,
    );
    return [];
  }
}

function findProjectByIdOrName(
  projects: TickTickProjectInfo[],
  configuredId: string | undefined,
  name: string,
): TickTickProjectInfo | undefined {
  return configuredId
    ? projects.find((project) => project.id === configuredId)
    : projects.find((project) => project.name.trim().toLowerCase() === name);
}

function findProjectFolderTargets(
  projects: TickTickProjectInfo[],
  config: AppConfig,
): TickTickProjectInfo[] {
  if (config.ticktickProjectsGroupId) {
    return projects.filter(
      (project) =>
        project.groupId === config.ticktickProjectsGroupId &&
        isActiveAnalyticsProject(project),
    );
  }

  const configuredProject = config.ticktickProjectsProjectId
    ? projects.find((project) => project.id === config.ticktickProjectsProjectId)
    : undefined;
  return configuredProject ? [configuredProject] : [];
}

function isActiveAnalyticsProject(project: TickTickProjectInfo): boolean {
  const name = project.name.trim();
  return (
    project.closed !== true &&
    name !== "" &&
    !/^[_\-\s]+$/.test(name) &&
    !name.startsWith("📁")
  );
}

function groupTasksByProject(tasks: NormalizedTask[]): Map<string, NormalizedTask[]> {
  const grouped = new Map<string, NormalizedTask[]>();
  for (const task of tasks) {
    if (!task.projectId) {
      continue;
    }

    const existing = grouped.get(task.projectId) ?? [];
    existing.push(task);
    grouped.set(task.projectId, existing);
  }

  return grouped;
}

function calculateTaskAgePenalty(
  tasks: NormalizedTask[],
  now: Date,
  freeDays: number,
): number {
  return tasks.reduce((sum, task) => {
    const date = new Date(task.modifiedAt ?? task.createdAt ?? now);
    const ageDays = Number.isNaN(date.getTime())
      ? 0
      : Math.floor((now.getTime() - date.getTime()) / (24 * 60 * 60 * 1000));
    return sum + 1 + Math.max(0, ageDays - freeDays);
  }, 0);
}

function normalizeTickTickTag(tag: string): string {
  return tag.trim().replace(/^#/, "");
}

function lastLocalDateKeys(count: number, timezone: string): string[] {
  const today = dateKey(new Date(), timezone);
  const [year, month, day] = today.split("-").map(Number);
  const todayUtc = Date.UTC(year, month - 1, day);

  return Array.from({ length: count }, (_, index) =>
    dateKey(
      new Date(todayUtc - (count - 1 - index) * 24 * 60 * 60 * 1000),
      timezone,
    ),
  );
}

function tickTickTaskToCompletedEvent(task: {
  id: string;
  title: string;
  completedAt?: string;
  raw?: unknown;
}): CompletedTaskEvent {
  return {
    id: `ticktick:${task.id}:${task.completedAt}`,
    taskId: task.id,
    title: task.title,
    completedAt: task.completedAt!,
    source: "ticktick",
    raw: task.raw,
  };
}

function getArg(args: string[], name: string): string | undefined {
  const index = args.indexOf(name);
  return index >= 0 ? args[index + 1] : undefined;
}

function getNumberArg(args: string[], name: string, fallback: number): number {
  const value = getArg(args, name);
  if (value === undefined) {
    return fallback;
  }

  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0) {
    throw new Error(`${name} must be a non-negative number`);
  }

  return parsed;
}

function hasFlag(args: string[], name: string): boolean {
  return args.includes(name);
}

async function mapLimit<T, R>(
  items: T[],
  limit: number,
  mapper: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = [];
  let nextIndex = 0;

  async function worker(): Promise<void> {
    while (nextIndex < items.length) {
      const currentIndex = nextIndex;
      nextIndex += 1;
      results[currentIndex] = await mapper(items[currentIndex]);
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, () => worker()),
  );
  return results;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function readStdin(): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }

  return Buffer.concat(chunks).toString("utf8");
}

function snapshotId(date: Date): string {
  return date.toISOString().replace(/[:.]/g, "-");
}

function printHelp(): void {
  console.log(`Usage:
  gtd-analytics auth:init [--code OAUTH_CODE]
  gtd-analytics sync [--concurrency 1] [--delay-ms 500] [--show-failures]
  gtd-analytics projects:list [--filter inbox]
  gtd-analytics metrics:capture-yesterday
  gtd-analytics telegram:send-daily
  gtd-analytics worker:daily
  gtd-analytics completed:recent [--days 30] [--limit 50]
  gtd-analytics heatmap:7days [--backfill]
  gtd-analytics import:completed-text [--year 2026] [--file completed.txt]
  gtd-analytics report:yesterday
  gtd-analytics report:today`);
}

main(process.argv.slice(2)).catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});

export { main };

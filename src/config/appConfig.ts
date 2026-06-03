import { JsonStorage } from "../storage/json/jsonStorage.js";
import type { AppConfig } from "../types.js";
import { loadEnvFile } from "./envFile.js";

const DEFAULT_REDIRECT_URI = "http://127.0.0.1:8765/callback";
const DEFAULT_TIMEZONE = "Europe/Moscow";
const DEFAULT_DAILY_REPORT_TIME = "21:30";

export async function loadAppConfig(storage: JsonStorage): Promise<AppConfig> {
  const stored = await storage.readConfig();
  const envFile = await loadEnvFile();

  return {
    ticktickClientId:
      process.env.TICKTICK_CLIENT_ID ??
      envFile.TICKTICK_CLIENT_ID ??
      stored.ticktickClientId,
    ticktickClientSecret:
      process.env.TICKTICK_CLIENT_SECRET ??
      envFile.TICKTICK_CLIENT_SECRET ??
      stored.ticktickClientSecret,
    ticktickInboxProjectId:
      process.env.TICKTICK_INBOX_PROJECT_ID ??
      envFile.TICKTICK_INBOX_PROJECT_ID ??
      stored.ticktickInboxProjectId,
    ticktickNextActionProjectId:
      process.env.TICKTICK_NEXT_ACTION_PROJECT_ID ??
      envFile.TICKTICK_NEXT_ACTION_PROJECT_ID ??
      stored.ticktickNextActionProjectId,
    ticktickProjectsProjectId:
      process.env.TICKTICK_PROJECTS_PROJECT_ID ??
      envFile.TICKTICK_PROJECTS_PROJECT_ID ??
      stored.ticktickProjectsProjectId,
    ticktickProjectsGroupId:
      process.env.TICKTICK_PROJECTS_GROUP_ID ??
      envFile.TICKTICK_PROJECTS_GROUP_ID ??
      stored.ticktickProjectsGroupId,
    heatmapCompletedReward: readNumberConfig(
      "HEATMAP_COMPLETED_REWARD",
      envFile,
      stored.heatmapCompletedReward,
      10,
    ),
    heatmapInboxPenalty: readNumberConfig(
      "HEATMAP_INBOX_PENALTY",
      envFile,
      stored.heatmapInboxPenalty,
      1,
    ),
    heatmapStaleNextActionPenalty: readNumberConfig(
      "HEATMAP_STALE_NEXT_ACTION_PENALTY",
      envFile,
      stored.heatmapStaleNextActionPenalty,
      2,
    ),
    heatmapStaleProjectPenalty: readNumberConfig(
      "HEATMAP_STALE_PROJECT_PENALTY",
      envFile,
      stored.heatmapStaleProjectPenalty,
      3,
    ),
    heatmapBacklogFilterPenalty: readNumberConfig(
      "HEATMAP_BACKLOG_FILTER_PENALTY",
      envFile,
      stored.heatmapBacklogFilterPenalty,
      2,
    ),
    heatmapBacklogTag:
      process.env.HEATMAP_BACKLOG_TAG ??
      envFile.HEATMAP_BACKLOG_TAG ??
      stored.heatmapBacklogTag ??
      "беклог",
    telegramBotToken:
      process.env.TELEGRAM_BOT_TOKEN ??
      envFile.TELEGRAM_BOT_TOKEN ??
      stored.telegramBotToken,
    telegramChatId:
      process.env.TELEGRAM_CHAT_ID ??
      envFile.TELEGRAM_CHAT_ID ??
      stored.telegramChatId,
    dailyReportTime:
      process.env.DAILY_REPORT_TIME ??
      envFile.DAILY_REPORT_TIME ??
      stored.dailyReportTime ??
      DEFAULT_DAILY_REPORT_TIME,
    ticktickRedirectUri:
      process.env.TICKTICK_REDIRECT_URI ??
      envFile.TICKTICK_REDIRECT_URI ??
      stored.ticktickRedirectUri ??
      DEFAULT_REDIRECT_URI,
    timezone:
      process.env.APP_TIMEZONE ??
      envFile.APP_TIMEZONE ??
      stored.timezone ??
      DEFAULT_TIMEZONE,
  };
}

export async function saveAuthConfig(
  storage: JsonStorage,
  config: AppConfig,
): Promise<void> {
  await storage.writeConfig(config);
}

function readNumberConfig(
  key: string,
  envFile: Record<string, string>,
  storedValue: number | undefined,
  fallback: number,
): number {
  const value = process.env[key] ?? envFile[key];
  if (value === undefined || value === "") {
    return storedValue ?? fallback;
  }

  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

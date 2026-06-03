import { rawScoreToHeatCell } from "../analytics/heatmap.js";
import { formatStaleTaskDebug } from "../analytics/staleness.js";
import type { DailyMetricsObservation, HeatmapDay } from "../types.js";

const LABEL_WIDTH = 5;
const CELL_WIDTH = 6;

/** Escapes text for Telegram parse_mode=HTML. */
export function escapeTelegramHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

export function renderTelegramDailyReport(input: {
  today: string;
  confession: string;
  todayMetrics?: HeatmapDay;
  completedToday: number;
  observation: DailyMetricsObservation;
  days: HeatmapDay[];
}): string {
  const score = input.todayMetrics?.score ?? 0;
  const raw = input.todayMetrics?.rawScore ?? 0;
  const reward = input.todayMetrics?.rewardPoints ?? 0;
  const penalty = input.todayMetrics?.penaltyPoints ?? 0;
  const weekTable = renderWeekMetricsTable(input.days);
  const backlogLines = formatBacklogStaleLines(
    input.observation.backlogFilterStaleTasks,
  );

  const blocks = [
    `<b>TickTick · ${escapeTelegramHtml(input.today)}</b>`,
    "",
    `<i>${escapeTelegramHtml(input.confession)}</i>`,
    "",
    "<b>Сегодня</b>",
    `попугаи <b>${score}</b> · done <b>${input.completedToday}</b> · inbox <b>${input.observation.inboxOpenTaskCount}</b> · беклог <b>${input.observation.backlogFilterStaleCount}</b>`,
    `баланс <code>+${reward} / −${penalty}</code> · raw <code>${formatRaw(raw)}</code>`,
    ...backlogLines,
    "",
    "<b>Неделя</b> <i>map: больше # — лучше raw (как GitHub commits)</i>",
    `<pre>${escapePreformatted(weekTable)}</pre>`,
  ];

  return blocks.join("\n");
}

export function renderWeekMetricsTable(days: HeatmapDay[]): string {
  if (days.length === 0) {
    return "нет данных";
  }

  const rows: Array<{ label: string; cells: string[] }> = [
    { label: "date", cells: days.map((day) => day.dateKey.slice(5)) },
    {
      label: "map",
      cells: days.map((day) => rawScoreToHeatCell(day.rawScore, CELL_WIDTH)),
    },
    { label: "pop", cells: days.map((day) => String(day.score)) },
    { label: "done", cells: days.map((day) => String(day.completedCount)) },
    { label: "inbox", cells: days.map((day) => String(day.inboxOpenTaskCount)) },
    { label: "back", cells: days.map((day) => String(day.backlogFilterStaleCount)) },
    { label: "raw", cells: days.map((day) => formatRaw(day.rawScore)) },
  ];

  return buildFixedWidthTable(rows);
}

function buildFixedWidthTable(
  rows: Array<{ label: string; cells: string[] }>,
): string {
  return rows.map((row) => formatTableRow(row.label, row.cells)).join("\n");
}

function formatTableRow(label: string, cells: string[]): string {
  const labelCell = fitCell(label, LABEL_WIDTH).padEnd(LABEL_WIDTH, " ");
  const dataCells = cells.map((cell) => fitCell(cell, CELL_WIDTH).padStart(CELL_WIDTH, " "));
  return `${labelCell} ${dataCells.join(" ")}`;
}

/** ASCII-only, max length — safe for Telegram &lt;pre&gt; alignment. */
function fitCell(value: string, width: number): string {
  const ascii = value.replace(/[^\x20-\x7E+-]/g, "?");
  return ascii.length > width ? ascii.slice(0, width) : ascii;
}

function formatRaw(rawScore: number): string {
  return rawScore > 0 ? `+${rawScore}` : String(rawScore);
}

function escapePreformatted(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;");
}

function formatBacklogStaleLines(
  tasks: DailyMetricsObservation["backlogFilterStaleTasks"],
): string[] {
  if (!tasks || tasks.length === 0) {
    return [];
  }

  return [
    "",
    "<b>Беклог (протухло)</b>",
    ...tasks.map(
      (task) =>
        `<code>${escapeTelegramHtml(formatStaleTaskDebug(task))}</code>`,
    ),
  ];
}

export function renderTelegramHelpMessage(): string {
  return [
    "<b>Команды</b>",
    "",
    "/today — live-статистика за сегодня",
    "/stats — то же, что /today",
    "/help — эта подсказка",
  ].join("\n");
}

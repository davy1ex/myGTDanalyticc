import { createHash } from "node:crypto";
import type { CompletedTaskEvent } from "../types.js";
import { localDateIso } from "../utils/date.js";

const MONTHS: Record<string, number> = {
  jan: 1,
  january: 1,
  feb: 2,
  february: 2,
  mar: 3,
  march: 3,
  apr: 4,
  april: 4,
  may: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12,
};

export interface ManualParseResult {
  events: CompletedTaskEvent[];
  skippedLines: string[];
}

export function parseManualCompletedText(
  text: string,
  options: { year: number; timezone: string },
): ManualParseResult {
  const events: CompletedTaskEvent[] = [];
  const skippedLines: string[] = [];

  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) {
      continue;
    }

    const match = trimmed.match(/^(.+?)\(([^)]*)\)$/);
    if (!match) {
      skippedLines.push(trimmed);
      continue;
    }

    const [, titlePart, datePart] = match;
    const dateMatch = datePart
      .trim()
      .match(/^([A-Za-z]+)\s+(\d{1,2})(?:,\s*(\d{4}))?/);
    if (!dateMatch) {
      skippedLines.push(trimmed);
      continue;
    }

    const month = MONTHS[dateMatch[1].toLowerCase()];
    const day = Number(dateMatch[2]);
    const year = dateMatch[3] ? Number(dateMatch[3]) : options.year;

    if (!month || !Number.isInteger(day) || day < 1 || day > 31) {
      skippedLines.push(trimmed);
      continue;
    }

    const title = titlePart.trim();
    const completedAt = localDateIso(year, month, day, options.timezone);
    const stableInput = `${title}|${year}|${month}|${day}|manual`;

    events.push({
      id: createHash("sha256").update(stableInput).digest("hex"),
      title,
      completedAt,
      source: "manual",
      raw: trimmed,
    });
  }

  return { events, skippedLines };
}

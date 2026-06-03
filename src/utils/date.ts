export function dateKey(date: Date, timezone: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);

  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

export function yesterdayKey(now: Date, timezone: string): string {
  const localToday = dateKey(now, timezone);
  const [year, month, day] = localToday.split("-").map(Number);
  const utcMidnight = Date.UTC(year, month - 1, day);
  return dateKey(new Date(utcMidnight - 24 * 60 * 60 * 1000), timezone);
}

export function localDateIso(
  year: number,
  month: number,
  day: number,
  timezone: string,
): string {
  const utcNoon = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
  const key = dateKey(utcNoon, timezone);

  if (key === `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`) {
    return utcNoon.toISOString();
  }

  return new Date(Date.UTC(year, month - 1, day, 0, 0, 0)).toISOString();
}

export function utcRangeForLocalDate(
  key: string,
  timezone: string,
): { startDate: string; endDate: string } {
  const [year, month, day] = key.split("-").map(Number);
  const start = zonedLocalTimeToUtc(year, month, day, 0, 0, 0, timezone);
  const nextStart = zonedLocalTimeToUtc(year, month, day + 1, 0, 0, 0, timezone);

  return {
    startDate: formatTickTickDate(start),
    endDate: formatTickTickDate(new Date(nextStart.getTime() - 1)),
  };
}

export function formatTickTickDate(date: Date): string {
  return date.toISOString().replace("Z", "+0000");
}

function zonedLocalTimeToUtc(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second: number,
  timezone: string,
): Date {
  let guess = new Date(Date.UTC(year, month - 1, day, hour, minute, second));

  for (let index = 0; index < 3; index += 1) {
    const offset = timezoneOffsetMs(guess, timezone);
    guess = new Date(
      Date.UTC(year, month - 1, day, hour, minute, second) - offset,
    );
  }

  return guess;
}

function timezoneOffsetMs(date: Date, timezone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  const asUtc = Date.UTC(
    Number(values.year),
    Number(values.month) - 1,
    Number(values.day),
    Number(values.hour),
    Number(values.minute),
    Number(values.second),
  );

  return asUtc - date.getTime();
}

import {
  addDays,
  addMonths,
  beginningOfMonth,
  beginningOfYear,
  dayEnd,
  dayStart,
  endOfMonth,
  endOfYear,
  isDay,
  parseDateTime,
  toDay,
} from "../time/dates";
import {
  type Day,
  type InputDateRange,
  QueryError,
  type TimeRange,
} from "./types";

const invalid = (value: unknown) =>
  new QueryError(
    "invalid_date_range",
    `Invalid date_range ${JSON.stringify(value)}`,
  );

export function parseInputDateRange(
  value: unknown,
  dashboard = true,
): InputDateRange {
  if (value === undefined || value === null)
    throw new QueryError(
      "invalid_date_range",
      "Required 'date_range' parameter missing",
    );
  if (typeof value === "string") {
    if (dashboard && (value === "realtime" || value === "realtime_30m"))
      return { kind: value };
    if (["day", "24h", "month", "year", "all"].includes(value))
      return { kind: value as "day" | "24h" | "month" | "year" | "all" };
    const days = value.match(/^(\d+)d$/);
    if (days) {
      const n = Number(days[1]);
      if (n > 0 && n <= 5000) return { kind: "last_n_days", n };
    }
    const months = value.match(/^(\d+)mo$/);
    if (months) {
      const n = Number(months[1]);
      if (n > 0 && n <= 100) return { kind: "last_n_months", n };
    }
    throw invalid(value);
  }
  if (
    Array.isArray(value) &&
    value.length === 2 &&
    value.every((v) => typeof v === "string")
  ) {
    const [from, to] = value as [string, string];
    if (isDay(from) && isDay(to)) return { kind: "date_range", from, to };
    const fromTs = parseDateTime(from);
    const toTs = parseDateTime(to);
    if (fromTs !== null && toTs !== null)
      return { kind: "datetime_range", from: fromTs, to: toTs };
    throw new QueryError(
      "invalid_date_range",
      `Invalid date_range '${JSON.stringify(value)}'.`,
    );
  }
  throw invalid(value);
}

export function parseRelativeDate(value: unknown): Day | null {
  if (typeof value !== "string") return null;
  if (!isDay(value))
    throw new QueryError(
      "invalid_relative_date",
      `Failed to convert '${value}' to date`,
    );
  return value;
}

export const range = (first: number, last: number): TimeRange =>
  first <= last ? { first, last } : { first: last, last: first };

export const dayRange = (from: Day, to: Day) =>
  range(dayStart(from), dayEnd(to));

export function buildRange(
  input: InputDateRange,
  relativeDate: Day | null,
  now: number,
  statsStart: Day | null,
): TimeRange {
  const date = relativeDate ?? toDay(now);
  switch (input.kind) {
    case "realtime":
      return range(now - 5 * 60, now + 5);
    case "realtime_30m":
      return range(now - 30 * 60, now + 5);
    case "day":
      return toDay(now) === date
        ? range(dayStart(date), now)
        : dayRange(date, date);
    case "24h":
      return range(now - 86400, now);
    case "month":
      return dayRange(beginningOfMonth(date), endOfMonth(date));
    case "year":
      return dayRange(beginningOfYear(date), endOfYear(date));
    case "all":
      return dayRange(statsStart ?? date, date);
    case "last_n_days":
      return dayRange(addDays(date, -input.n), addDays(date, -1));
    case "last_n_months":
      return dayRange(
        beginningOfMonth(addMonths(date, -input.n)),
        endOfMonth(addMonths(date, -1)),
      );
    case "date_range":
      return dayRange(input.from, input.to);
    case "datetime_range":
      return range(input.from, input.to);
  }
}

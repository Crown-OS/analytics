import {
  addDays,
  addYears,
  DAY,
  dayOfWeek,
  diffDays,
  toDay,
} from "../time/dates";
import { dayRange, range } from "./period";
import { type Compare, type Day, QueryError, type TimeRange } from "./types";

export function parseCompare(value: unknown): Compare {
  if (value === undefined || value === null) return null;
  if (value === "previous_period" || value === "year_over_year") return value;
  if (
    Array.isArray(value) &&
    value.length === 2 &&
    value.every((v) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v))
  )
    return { kind: "date_range", from: value[0], to: value[1] };
  throw new QueryError(
    "invalid_include",
    `Invalid include.compare '${JSON.stringify(value)}'`,
  );
}

export type ComparisonSource = {
  inputKind: string;
  range: TimeRange;
  now: number;
  compare: Exclude<Compare, null>;
  matchDayOfWeek: boolean;
};

function nextOccurring(dow: number, date: Day) {
  const diff = dow - dayOfWeek(date);
  return addDays(date, diff > 0 ? diff : diff + 7);
}

function previousOccurring(dow: number, date: Day) {
  const diff = dayOfWeek(date) - dow;
  return addDays(date, -(diff > 0 ? diff : diff + 7));
}

function shiftToNearest(dow: number, date: Day, reject: Day) {
  if (dayOfWeek(date) === dow) return date;
  return [nextOccurring(dow, date), previousOccurring(dow, date)]
    .sort((a, b) => Math.abs(diffDays(date, a)) - Math.abs(diffDays(date, b)))
    .filter((candidate) => candidate !== reject)[0] as Day;
}

const shiftYear = (seconds: number) =>
  Math.floor(Date.parse(`${addYears(toDay(seconds), -1)}T00:00:00Z`) / 1000) +
  (seconds % DAY);

function datetimeComparison(source: ComparisonSource): TimeRange {
  const { range: r, compare } = source;
  if (compare === "previous_period") {
    const offset = source.matchDayOfWeek ? 7 * DAY : DAY;
    return range(r.first - offset, r.last - offset);
  }
  if (compare === "year_over_year") {
    const first = shiftYear(r.first);
    const last = shiftYear(r.last);
    if (!source.matchDayOfWeek) return range(first, last);
    const sourceFirst = toDay(r.first);
    const comparisonFirst = toDay(first);
    const matched = shiftToNearest(
      dayOfWeek(sourceFirst),
      comparisonFirst,
      sourceFirst,
    );
    const shift = diffDays(matched, comparisonFirst) * DAY;
    return range(first + shift, last + shift);
  }
  return dayRange(compare.from, compare.to);
}

function matchDayOfWeek(
  first: Day,
  last: Day,
  sourceFirst: Day,
  enabled: boolean,
): [Day, Day] {
  if (!enabled) return [first, last];
  const newFirst = shiftToNearest(dayOfWeek(sourceFirst), first, sourceFirst);
  const shifted = diffDays(newFirst, first);
  return [newFirst, addDays(last, shifted)];
}

function trimmedDates(source: ComparisonSource): [Day, Day] {
  const first = toDay(source.range.first);
  const last = toDay(source.range.last);
  const today = toDay(source.now);
  const clamped = today < first ? first : today > last ? last : today;
  return [first, clamped];
}

function dateComparison(source: ComparisonSource): TimeRange {
  const { compare } = source;
  if (typeof compare === "object") return dayRange(compare.from, compare.to);
  const [first, last] = trimmedDates(source);
  if (compare === "year_over_year") {
    const start = addYears(first, -1);
    const end = addDays(start, diffDays(last, first));
    return dayRange(
      ...matchDayOfWeek(start, end, first, source.matchDayOfWeek),
    );
  }
  const shift = diffDays(first, last) - 1;
  return dayRange(
    ...matchDayOfWeek(
      addDays(first, shift),
      addDays(last, shift),
      first,
      source.matchDayOfWeek,
    ),
  );
}

function usesDatetime(source: ComparisonSource) {
  if (source.inputKind === "day")
    return toDay(source.now) === toDay(source.range.first);
  return source.inputKind === "24h";
}

export const comparisonRange = (source: ComparisonSource) =>
  usesDatetime(source) ? datetimeComparison(source) : dateComparison(source);

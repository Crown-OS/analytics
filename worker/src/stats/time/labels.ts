import type { Day, Query, TimeRange } from "../query/types";
import {
  addDays,
  addMonths,
  beginningOfMonth,
  beginningOfWeek,
  dayStart,
  diffDays,
  diffMonths,
  formatDateTime,
  parseNaiveDateTime,
  toDay,
} from "./dates";

export const timeDimension = (dimensions: string[]) =>
  dimensions.find((d) => d.startsWith("time"));

export const dateRangeOf = (range: TimeRange): [Day, Day] => [
  toDay(range.first),
  toDay(range.last),
];

export function dateOrWeekstart(date: Day, [first, last]: [Day, Day]) {
  const weekstart = beginningOfWeek(date);
  return weekstart >= first && weekstart <= last ? weekstart : date;
}

function labelsFor(
  dimension: string | undefined,
  query: Pick<Query, "range" | "now">,
): string[] {
  const [first, last] = dateRangeOf(query.range);
  switch (dimension) {
    case "time:month": {
      const buckets = diffMonths(last, beginningOfMonth(first));
      return Array.from({ length: buckets + 1 }, (_, i) =>
        addMonths(beginningOfMonth(last), -(buckets - i)),
      );
    }
    case "time:week": {
      const buckets = Math.floor(diffDays(last, beginningOfWeek(first)) / 7);
      return Array.from({ length: buckets + 1 }, (_, i) =>
        dateOrWeekstart(addDays(first, 7 * i), [first, last]),
      );
    }
    case "time:day":
      return Array.from({ length: diffDays(last, first) + 1 }, (_, i) =>
        addDays(first, i),
      );
    case "time:hour": {
      const from = query.range.first - (query.range.first % 3600);
      const buckets = Math.floor((query.range.last - from) / 3600);
      return Array.from({ length: buckets + 1 }, (_, i) =>
        formatDateTime(from + i * 3600),
      );
    }
    case "time:minute": {
      const from = query.range.first - (query.range.first % 60);
      const currentMinute = query.now - (query.now % 60);
      const labels: string[] = [];
      for (let t = from; t < query.range.last && t < currentMinute; t += 60)
        labels.push(formatDateTime(t));
      return labels;
    }
    default:
      return [];
  }
}

export const timeLabels = (
  query: Pick<Query, "range" | "now" | "dimensions">,
) => labelsFor(timeDimension(query.dimensions), query);

function bucketStart(label: string, dimension: string) {
  if (/^\d{4}-\d{2}-\d{2}$/.test(label))
    return dayStart(dimension === "time:week" ? beginningOfWeek(label) : label);
  return parseNaiveDateTime(label);
}

function bucketEnd(label: string, dimension: string) {
  const start = bucketStart(label, dimension);
  if (start === null) return null;
  switch (dimension) {
    case "time:month":
      return dayStart(addMonths(toDay(start), 1)) - 1;
    case "time:week":
      return start + 7 * 86400 - 1;
    case "time:day":
      return start + 86400 - 1;
    case "time:hour":
      return start + 3600 - 1;
    default:
      return start + 59;
  }
}

export function partialTimeLabels(
  labels: string[],
  query: Pick<Query, "range" | "now" | "dimensions">,
) {
  const dimension = timeDimension(query.dimensions) ?? "";
  const cutoff = Math.min(query.now, query.range.last);
  const firstLabel = labels[0];
  const lastLabel = labels[labels.length - 1];
  const result: string[] = [];
  if (firstLabel !== undefined) {
    const start = bucketStart(firstLabel, dimension);
    if (start !== null && query.range.first > start) result.push(firstLabel);
  }
  if (lastLabel !== undefined) {
    const end = bucketEnd(lastLabel, dimension);
    if (end !== null && end > cutoff && !result.includes(lastLabel))
      result.push(lastLabel);
  }
  return result;
}

export function presentIndex(
  labels: string[],
  query: Pick<Query, "range" | "now" | "dimensions">,
) {
  const today = toDay(query.now);
  let current: string;
  switch (timeDimension(query.dimensions)) {
    case "time:month":
      current = beginningOfMonth(today);
      break;
    case "time:week":
      current = dateOrWeekstart(today, dateRangeOf(query.range));
      break;
    case "time:day":
      current = today;
      break;
    case "time:hour":
      current = formatDateTime(query.now - (query.now % 3600));
      break;
    default:
      current = formatDateTime(query.now - (query.now % 60));
  }
  const index = labels.indexOf(current);
  return index === -1 ? null : index;
}

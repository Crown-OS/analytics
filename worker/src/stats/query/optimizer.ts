import {
  beginningOfMonth,
  beginningOfYear,
  dayEnd,
  dayStart,
  endOfMonth,
  toDay,
} from "../time/dates";
import { timeDimension } from "../time/labels";
import { range } from "./period";
import type { LeafFilter, Query } from "./types";

function resolveTimeDimension(query: Query) {
  const span = query.range.last - query.range.first;
  if (Math.floor(span / 3600) <= 48) return "time:hour";
  if (Math.floor(span / 86400) <= 40) return "time:day";
  if (Math.floor(span / (7 * 86400)) <= 52) return "time:week";
  return "time:month";
}

const updateGroupByTime = (query: Query): Query => ({
  ...query,
  dimensions: query.dimensions.map((d) =>
    d === "time" ? resolveTimeDimension(query) : d,
  ),
});

function addMissingOrderBy(query: Query): Query {
  if (query.orderBy) return query;
  const time = timeDimension(query.dimensions);
  const metric = query.metrics[0] as string;
  return {
    ...query,
    orderBy: time
      ? [
          [time, "asc"],
          [metric, "desc"],
        ]
      : [[metric, "desc"]],
  };
}

function updateTimeInOrderBy(query: Query): Query {
  const time = timeDimension(query.dimensions);
  return {
    ...query,
    orderBy: (query.orderBy ?? []).map(([value, direction]) => [
      value === "time" && time ? time : value,
      direction,
    ]),
  };
}

const HOSTNAME_DIMENSIONS: Record<string, string> = {
  "visit:source": "visit:entry_page_hostname",
  "visit:entry_page": "visit:entry_page_hostname",
  "visit:utm_medium": "visit:entry_page_hostname",
  "visit:utm_source": "visit:entry_page_hostname",
  "visit:utm_campaign": "visit:entry_page_hostname",
  "visit:utm_content": "visit:entry_page_hostname",
  "visit:utm_term": "visit:entry_page_hostname",
  "visit:referrer": "visit:entry_page_hostname",
  "visit:exit_page": "visit:exit_page_hostname",
};

function extendHostnameFilters(query: Query): Query {
  const hostnameFilters = query.filters.filter(
    (f): f is LeafFilter =>
      f.kind === "leaf" && f.dimension === "event:hostname",
  );
  if (hostnameFilters.length === 0) return query;
  const extra = query.dimensions.flatMap((dimension) => {
    const target = HOSTNAME_DIMENSIONS[dimension];
    return target
      ? hostnameFilters.map((f) => ({ ...f, dimension: target }))
      : [];
  });
  return { ...query, filters: [...query.filters, ...extra] };
}

function shouldTrim(query: Query) {
  const today = toDay(query.now);
  const first = toDay(query.range.first);
  const last = toDay(query.range.last);
  switch (query.inputDateRange.kind) {
    case "month":
      return first === beginningOfMonth(today) && last === endOfMonth(today);
    case "year":
      return (
        first === beginningOfYear(today) &&
        last === `${today.slice(0, 4)}-12-31`
      );
    case "day":
      return (
        query.include.compare === null && first === today && last === today
      );
    default:
      return false;
  }
}

function trimRelativeDateRange(query: Query): Query {
  if (!shouldTrim(query)) return query;
  if (query.inputDateRange.kind === "day") {
    const currentHourEnd = query.now - (query.now % 3600) + 3599;
    return { ...query, range: range(query.range.first, currentHourEnd) };
  }
  const today = toDay(query.now);
  const last = toDay(query.range.last);
  return {
    ...query,
    range: range(
      dayStart(toDay(query.range.first)),
      dayEnd(today < last ? today : last),
    ),
  };
}

const setJoinType = (query: Query): Query =>
  query.dimensions.includes("time:minute") ||
  query.dimensions.includes("time:hour")
    ? { ...query, joinType: "full" }
    : query;

const PIPELINE = [
  updateGroupByTime,
  addMissingOrderBy,
  updateTimeInOrderBy,
  extendHostnameFilters,
  trimRelativeDateRange,
  setJoinType,
];

export const optimize = (query: Query) =>
  PIPELINE.reduce((q, step) => step(q), query);

import { parseCompare } from "./query/comparisons";
import { parseFilters } from "./query/filters";
import { DEFAULT_PAGINATION, defaultInclude } from "./query/parse";
import { parseRelativeDate } from "./query/period";
import type { InputDateRange, ParsedParams } from "./query/types";
import { isDay } from "./time/dates";

function inputDateRange(params: URLSearchParams): InputDateRange {
  const period = params.get("period") ?? "30d";
  switch (period) {
    case "realtime":
      return { kind: "realtime" };
    case "30m":
      return { kind: "realtime_30m" };
    case "day":
    case "24h":
    case "month":
    case "year":
    case "all":
      return { kind: period };
    case "7d":
    case "28d":
    case "30d":
    case "91d":
      return { kind: "last_n_days", n: Number.parseInt(period, 10) };
    case "6mo":
    case "12mo":
      return { kind: "last_n_months", n: Number.parseInt(period, 10) };
    case "custom": {
      const [from, to] =
        params.get("from") && params.get("to")
          ? [params.get("from") as string, params.get("to") as string]
          : (params.get("date") ?? "").split(",").map((d) => d.trim());
      if (from && to && isDay(from) && isDay(to))
        return { kind: "date_range", from, to };
      return { kind: "last_n_days", n: 30 };
    }
    default:
      return { kind: "last_n_days", n: 30 };
  }
}

function filters(params: URLSearchParams) {
  const raw = params.get("filters");
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parseFilters(parsed) : [];
  } catch {
    return [];
  }
}

function compare(params: URLSearchParams) {
  const period = params.get("period");
  if (period === "realtime" || period === "all") return null;
  const comparison = params.get("comparison");
  if (comparison === "previous_period" || comparison === "year_over_year")
    return comparison;
  const from = params.get("compare_from");
  const to = params.get("compare_to");
  if (comparison === "custom" && from && to && isDay(from) && isDay(to))
    return parseCompare([from, to]);
  return null;
}

export function legacyParams(params: URLSearchParams): ParsedParams {
  const date = params.get("date");
  const relativeDate =
    date && date !== "today" && isDay(date) ? parseRelativeDate(date) : null;
  return {
    inputDateRange: inputDateRange(params),
    relativeDate: params.get("period") === "custom" ? null : relativeDate,
    metrics: ["visitors"],
    dimensions: [],
    filters: filters(params),
    orderBy: null,
    pagination: DEFAULT_PAGINATION,
    include: {
      ...defaultInclude(),
      compare: compare(params),
      compare_match_day_of_week: params.get("match_day_of_week") === "true",
    },
  };
}

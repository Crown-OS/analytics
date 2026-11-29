import { parseCompare } from "./comparisons";
import { isValidFilterDimension, parseFilters } from "./filters";
import { parseInputDateRange, parseRelativeDate } from "./period";
import {
  type Direction,
  type Include,
  METRICS,
  type Metric,
  type OrderBy,
  type Pagination,
  type ParsedParams,
  QueryError,
} from "./types";

export const DEFAULT_PAGINATION: Pagination = { limit: 10_000, offset: 0 };

const TIME_DIMENSIONS = [
  "time",
  "time:minute",
  "time:hour",
  "time:day",
  "time:week",
  "time:month",
];

const show = (value: unknown) => JSON.stringify(value);

export const isTimeDimension = (dimension: string) =>
  dimension.startsWith("time");

export function parseMetric(value: unknown): Metric {
  if (
    typeof value === "string" &&
    (METRICS as readonly string[]).includes(value)
  )
    return value as Metric;
  throw new QueryError("invalid_metrics", `Unknown metric '${show(value)}'.`);
}

function parseMetrics(value: unknown) {
  if (!Array.isArray(value) || value.length === 0)
    throw new QueryError(
      "invalid_metrics",
      "Expected at least one valid metric in 'metrics'",
    );
  return value.map(parseMetric);
}

const isDimension = (value: unknown): value is string =>
  typeof value === "string" &&
  (TIME_DIMENSIONS.includes(value) ||
    value === "event:prop_key" ||
    isValidFilterDimension(value));

export function parseDimensions(value: unknown): string[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value) || !value.every(isDimension))
    throw new QueryError(
      "invalid_dimensions",
      `Invalid dimensions '${show(value)}'`,
    );
  return value;
}

function parseOrderBy(value: unknown): OrderBy | null {
  if (value === undefined || value === null) return null;
  if (!Array.isArray(value))
    throw new QueryError(
      "invalid_order_by",
      `Invalid order_by '${show(value)}'.`,
    );
  return value.map((entry) => {
    const valid =
      Array.isArray(entry) &&
      entry.length === 2 &&
      (isDimension(entry[0]) ||
        (METRICS as readonly string[]).includes(entry[0])) &&
      (entry[1] === "asc" || entry[1] === "desc");
    if (!valid)
      throw new QueryError(
        "invalid_order_by",
        `Invalid order_by entry '${show(entry)}'.`,
      );
    return [entry[0] as string, entry[1] as Direction];
  });
}

function parsePagination(value: unknown): Pagination {
  if (!value || typeof value !== "object") return { ...DEFAULT_PAGINATION };
  const raw = value as Record<string, unknown>;
  const limit = Number.isInteger(raw.limit)
    ? (raw.limit as number)
    : DEFAULT_PAGINATION.limit;
  const offset = Number.isInteger(raw.offset)
    ? (raw.offset as number)
    : DEFAULT_PAGINATION.offset;
  return { limit: Math.max(0, limit), offset: Math.max(0, offset) };
}

export function defaultInclude(): Include {
  return {
    imports: false,
    imports_meta: false,
    time_labels: false,
    time_label_result_indices: false,
    empty_metrics: false,
    present_index: false,
    partial_time_labels: false,
    total_rows: false,
    compare: null,
    compare_match_day_of_week: false,
  };
}

function parseInclude(value: unknown): Include {
  const raw = (value && typeof value === "object" ? value : {}) as Record<
    string,
    unknown
  >;
  return {
    ...defaultInclude(),
    imports: raw.imports === true,
    imports_meta: raw.imports_meta === true,
    compare: parseCompare(raw.compare),
    compare_match_day_of_week: raw.compare_match_day_of_week === true,
    time_labels: raw.time_labels === true,
    partial_time_labels: raw.partial_time_labels === true,
    present_index: raw.present_index === true,
    empty_metrics: raw.empty_metrics === true,
  };
}

export function parseDashboardQuery(body: unknown): ParsedParams {
  const params = (body && typeof body === "object" ? body : {}) as Record<
    string,
    unknown
  >;
  return {
    inputDateRange: parseInputDateRange(params.date_range),
    relativeDate: parseRelativeDate(params.relative_date),
    dimensions: parseDimensions(params.dimensions),
    filters: parseFilters(params.filters),
    metrics: parseMetrics(params.metrics),
    orderBy: parseOrderBy(params.order_by),
    pagination: parsePagination(params.pagination),
    include: parseInclude(params.include),
  };
}

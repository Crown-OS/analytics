import { preloadGoals } from "../goals";
import { timeDimension } from "../time/labels";
import { comparisonRange } from "./comparisons";
import {
  allLeafFilters,
  dimensionsUsedInFilters,
  filteringOnDimension,
  toplevelFilter,
} from "./filters";
import { isTimeDimension } from "./parse";
import { buildRange } from "./period";
import { resolveSegments, type SegmentLoader } from "./segments";
import {
  sessionsJoinEvents,
  validateNoMetricsDimensionsConflict,
} from "./table-decider";
import {
  type Day,
  type Filter,
  type Goal,
  type Metric,
  type ParsedParams,
  type Query,
  QueryError,
} from "./types";

export type SiteData = {
  goals: Goal[];
  statsStart: Day | null;
  imported?: { first: Day; last: Day } | null;
  loadSegments: SegmentLoader;
};

const PATTERN_OPERATORS = new Set([
  "matches",
  "matches_not",
  "matches_wildcard",
  "matches_wildcard_not",
]);
const TOPLEVEL_ONLY = ["event:goal", "event:hostname"];
const MAX_MINUTE_INTERVAL_SECONDS = 30 * 3600;

function validateOrderBy(query: Query) {
  if (!query.orderBy) return;
  const valid = new Set<string>([...query.metrics, ...query.dimensions]);
  const invalid = query.orderBy.find(([value]) => !valid.has(value));
  if (invalid)
    throw new QueryError(
      "invalid_order_by",
      `Invalid order_by entry '${JSON.stringify(invalid)}'. Entry is not a queried metric or dimension.`,
    );
}

function validateCaseSensitiveModifier(query: Query) {
  const invalid = allLeafFilters(query.filters).find(
    (f) =>
      PATTERN_OPERATORS.has(f.op) &&
      f.modifiers &&
      "case_sensitive" in f.modifiers,
  );
  if (invalid)
    throw new QueryError(
      "invalid_filters",
      "Invalid filters. The case_sensitive modifier is not allowed with pattern operators",
    );
}

function validateToplevelOnly(query: Query) {
  const nested = dimensionsUsedInFilters(query.filters, {
    minDepth: 1,
    behavioral: "ignore",
  }).find((d) => TOPLEVEL_ONLY.includes(d));
  if (nested)
    throw new QueryError(
      "invalid_filters",
      `Invalid filters. Dimension \`${nested}\` can only be filtered at the top level.`,
    );
}

function validateTimeGranularity(query: Query) {
  if (
    timeDimension(query.dimensions) === "time:minute" &&
    query.range.last - query.range.first > MAX_MINUTE_INTERVAL_SECONDS
  )
    throw new QueryError(
      "invalid_dimensions",
      "Invalid dimensions. Dimension `time:minute` is only supported for time ranges up to 30 hours.",
    );
}

function validateSpecialMetricsFilters(query: Query) {
  const special = query.metrics.some(
    (m) => m === "conversion_rate" || m === "group_conversion_rate",
  );
  const deepProps = dimensionsUsedInFilters(query.filters, {
    minDepth: 1,
  }).some((d) => d.startsWith("event:props:"));
  if (special && deepProps)
    throw new QueryError(
      "invalid_filters",
      "Invalid filters. When `conversion_rate` or `group_conversion_rate` metrics are used, custom property filters can only be used on top level.",
    );
}

function validateBehavioral(filters: Filter[], depth = 0) {
  for (const filter of filters) {
    if ("filters" in filter) validateBehavioral(filter.filters, depth);
    else if ("filter" in filter)
      validateBehavioral(
        [filter.filter],
        filter.kind === "has_done" || filter.kind === "has_not_done"
          ? depth + 1
          : depth,
      );
    else if (depth > 1)
      throw new QueryError(
        "invalid_filters",
        "Invalid filters. Behavioral filters (has_done, has_not_done) cannot be nested.",
      );
    else if (depth === 1 && !filter.dimension.startsWith("event:"))
      throw new QueryError(
        "invalid_filters",
        "Invalid filters. Behavioral filters (has_done, has_not_done) can only be used with event dimension filters.",
      );
  }
}

const pageFiltered = (query: Query) =>
  filteringOnDimension(query.filters, "event:page", { behavioral: "ignore" });

function validateMetric(metric: Metric, query: Query) {
  switch (metric) {
    case "conversion_rate":
    case "group_conversion_rate":
      if (
        query.dimensions.includes("event:goal") ||
        filteringOnDimension(query.filters, "event:goal", {
          behavioral: "ignore",
        })
      )
        return;
      throw new QueryError(
        "invalid_metrics",
        `Metric \`${metric}\` can only be queried with event:goal filters or dimensions.`,
      );
    case "scroll_depth":
      if (
        query.dimensions.includes("event:page") ||
        toplevelFilter(query.filters, "event:page")
      )
        return;
      throw new QueryError(
        "invalid_metrics",
        `Metric \`${metric}\` can only be queried with event:page filters or dimensions.`,
      );
    case "exit_rate": {
      const dims = [...query.dimensions].sort().join(",");
      const allowed =
        dims === "visit:exit_page" ||
        dims === "visit:exit_page,visit:exit_page_hostname";
      if (allowed && !sessionsJoinEvents(query)) return;
      if (dims === "visit:exit_page")
        throw new QueryError(
          "invalid_metrics",
          `Metric \`${metric}\` cannot be queried when filtering on event dimensions.`,
        );
      throw new QueryError(
        "invalid_metrics",
        `Metric \`${metric}\` requires a \`"visit:exit_page"\` dimension. No other dimensions are allowed.`,
      );
    }
    case "views_per_visit":
      if (pageFiltered(query))
        throw new QueryError(
          "invalid_metrics",
          `Metric \`${metric}\` cannot be queried with a filter on \`event:page\`.`,
        );
      if (query.dimensions.some((d) => !isTimeDimension(d)))
        throw new QueryError(
          "invalid_metrics",
          `Metric \`${metric}\` cannot be queried with non-time dimensions.`,
        );
      return;
    case "time_on_page":
      if (query.dimensions.includes("event:page") || pageFiltered(query))
        return;
      throw new QueryError(
        "invalid_metrics",
        `Metric \`${metric}\` can only be queried with event:page filters or dimensions.`,
      );
    default:
      return;
  }
}

function validateInclude(query: Query) {
  if (query.include.time_labels && !query.dimensions.some(isTimeDimension))
    throw new QueryError(
      "invalid_include",
      "Invalid include.time_labels: requires a time dimension.",
    );
}

export async function buildQuery(
  params: ParsedParams,
  site: SiteData,
  now: number,
): Promise<Query> {
  const filters = await resolveSegments(params.filters, site.loadSegments);
  const range = buildRange(
    params.inputDateRange,
    params.relativeDate,
    now,
    site.statsStart,
  );
  const query: Query = {
    inputDateRange: params.inputDateRange,
    range,
    comparisonRange: null,
    metrics: params.metrics,
    dimensions: params.dimensions,
    filters,
    orderBy: params.orderBy,
    pagination: params.pagination,
    include: params.include,
    now,
    goals: preloadGoals(site.goals, params.dimensions, filters),
    statsStart: site.statsStart,
    smearSessionMetrics: false,
    joinType: "left",
    imports: {
      available: site.imported ?? null,
      included: false,
      skipReason: null,
    },
  };

  validateOrderBy(query);
  validateCaseSensitiveModifier(query);
  validateToplevelOnly(query);
  validateTimeGranularity(query);
  validateSpecialMetricsFilters(query);
  validateBehavioral(query.filters);
  for (const metric of query.metrics) validateMetric(metric, query);
  validateNoMetricsDimensionsConflict(query);
  validateInclude(query);

  if (query.include.compare)
    query.comparisonRange = comparisonRange({
      inputKind: query.inputDateRange.kind,
      range: query.range,
      now,
      compare: query.include.compare,
      matchDayOfWeek: query.include.compare_match_day_of_week,
    });
  return query;
}

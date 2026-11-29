import { toIso } from "../time/dates";
import { partialTimeLabels, presentIndex, timeLabels } from "../time/labels";
import { toApiFilter } from "./filters";
import { defaultValue } from "./metrics";
import type { ResultRow, RunOutput } from "./runner";
import type { Include, Query } from "./types";

const IMPORTS_WARNINGS: Partial<Record<string, string>> = {
  unsupported_query:
    "Imported stats are not included in the results because query parameters are not supported. For more information, see: https://plausible.io/docs/stats-api#filtering-imported-stats",
  unsupported_interval:
    "Imported stats are not included because the time dimension (i.e. the interval) is too short.",
};

function importsMeta(query: Query) {
  if (!query.include.imports && !query.include.imports_meta) return {};
  const reason = query.imports.skipReason;
  const warning = reason ? IMPORTS_WARNINGS[reason] : undefined;
  return {
    imports_included: query.imports.included,
    ...(reason ? { imports_skip_reason: reason } : {}),
    ...(warning ? { imports_warning: warning } : {}),
  };
}

const indicesFor = (labels: string[], rows: ResultRow[]) => {
  const lookup = new Map(rows.map((row, i) => [String(row.dimensions[0]), i]));
  return labels.map((label) => lookup.get(label) ?? null);
};

function meta(output: RunOutput) {
  const query = output.mainQuery;
  const include = query.include;
  const result: Record<string, unknown> = { ...importsMeta(query) };
  if (include.empty_metrics && !query.dimensions.includes("event:goal"))
    result.empty_metrics = query.metrics.map(defaultValue);
  if (!include.time_labels) return sortKeys(result);

  const labels = timeLabels(query);
  result.time_labels = labels;
  if (include.time_label_result_indices)
    result.time_label_result_indices = indicesFor(labels, output.mainResults);
  const comparison = output.comparisonQuery;
  const comparisonLabels = comparison ? timeLabels(comparison) : null;
  if (comparison && comparisonLabels) {
    result.comparison_time_labels = comparisonLabels;
    if (include.time_label_result_indices)
      result.comparison_time_label_result_indices = indicesFor(
        comparisonLabels,
        output.comparisonResults ?? [],
      );
  }
  if (include.present_index) result.present_index = presentIndex(labels, query);
  if (include.partial_time_labels) {
    result.partial_time_labels = partialTimeLabels(labels, query);
    if (comparison && comparisonLabels)
      result.comparison_partial_time_labels = partialTimeLabels(
        comparisonLabels,
        comparison,
      );
  }
  return sortKeys(result);
}

const sortKeys = (object: Record<string, unknown>) =>
  Object.fromEntries(
    Object.entries(object).sort(([a], [b]) => a.localeCompare(b)),
  );

function includeEcho(include: Include) {
  const compare =
    include.compare && typeof include.compare === "object"
      ? [include.compare.from, include.compare.to]
      : include.compare;
  const entries = Object.entries({ ...include, compare }).filter(([, value]) =>
    Boolean(value),
  );
  return Object.fromEntries(entries);
}

function queryEcho(output: RunOutput, domain: string) {
  const query = output.mainQuery;
  const echo: Record<string, unknown> = {
    site_id: domain,
    metrics: query.metrics,
    date_range: [toIso(query.range.first), toIso(query.range.last)],
  };
  if (query.include.compare && output.comparisonQuery)
    echo.comparison_date_range = [
      toIso(output.comparisonQuery.range.first),
      toIso(output.comparisonQuery.range.last),
    ];
  echo.filters = query.filters.map(toApiFilter);
  echo.dimensions = query.dimensions;
  echo.order_by = query.orderBy ?? [];
  echo.include = includeEcho(query.include);
  if (query.pagination) echo.pagination = query.pagination;
  return echo;
}

export function toResponse(output: RunOutput, domain: string) {
  const body: Record<string, unknown> = { results: output.results };
  if (output.timeseriesComparison)
    body.comparison_results = output.timeseriesComparison;
  body.meta = meta(output);
  body.query = queryEcho(output, domain);
  return body;
}

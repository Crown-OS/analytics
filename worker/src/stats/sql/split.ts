import { renameDimensions } from "../query/filters";
import { partitionMetrics, type TableType } from "../query/table-decider";
import type { Metric, Query } from "../query/types";

const NEEDS_VISITORS: Metric[] = [
  "percentage",
  "conversion_rate",
  "group_conversion_rate",
  "time_on_page",
];

export function withVisitorsIfNeeded(metrics: Metric[]): Metric[] {
  const needed = NEEDS_VISITORS.some((m) => metrics.includes(m));
  return needed && !metrics.includes("visitors")
    ? [...metrics, "visitors"]
    : metrics;
}

const PAGE_RENAMES: Record<string, string> = {
  "event:page": "visit:entry_page",
  "event:hostname": "visit:entry_page_hostname",
};

function sessionsQuery(query: Query, metrics: Metric[]): Query {
  const renames = Object.fromEntries(
    Object.entries(PAGE_RENAMES).filter(([from]) =>
      query.dimensions.includes(from),
    ),
  );
  const active = Object.keys(renames).length > 0;
  return {
    ...query,
    metrics,
    dimensions: query.dimensions.map((d) => renames[d] ?? d),
    filters: active ? renameDimensions(query.filters, renames) : query.filters,
  };
}

export type SplitPart = { table: TableType; query: Query };

export function split(query: Query): SplitPart[] {
  return partitionMetrics(withVisitorsIfNeeded(query.metrics), query).map(
    ([table, metrics]) => {
      if (table === "events") return { table, query: { ...query, metrics } };
      if (table === "sessions")
        return { table, query: sessionsQuery(query, metrics) };
      return {
        table,
        query: { ...sessionsQuery(query, metrics), smearSessionMetrics: true },
      };
    },
  );
}

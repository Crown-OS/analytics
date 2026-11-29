import { dimensionsUsedInFilters, filteringOnDimension } from "./filters";
import { type Metric, type Query, QueryError } from "./types";

type Partition = "event" | "session" | "either" | "other";

type Partitioned<T> = Record<Partition, T[]>;

type DecisionQuery = Pick<Query, "dimensions" | "filters">;

const SESSION_ONLY_DIMENSIONS = new Set([
  "visit:entry_page",
  "visit:entry_page_hostname",
  "visit:exit_page",
  "visit:exit_page_hostname",
]);

export function dimensionPartition(dimension: string): Partition {
  if (dimension.startsWith("event:")) return "event";
  if (SESSION_ONLY_DIMENSIONS.has(dimension)) return "session";
  return "either";
}

const EVENT_METRICS = new Set<Metric>([
  "scroll_depth",
  "pageviews",
  "events",
  "time_on_page",
]);
const SESSION_METRICS = new Set<Metric>([
  "bounce_rate",
  "visit_duration",
  "views_per_visit",
  "exit_rate",
]);

export function metricPartition(
  query: DecisionQuery,
  metric: Metric,
): Partition {
  if (metric === "visitors" || metric === "visits")
    return query.dimensions.includes("time:minute") &&
      !filteringOnDimension(query.filters, "event:goal")
      ? "session"
      : "either";
  if (metric === "total_visitors") return "other";
  if (EVENT_METRICS.has(metric)) return "event";
  if (SESSION_METRICS.has(metric)) return "session";
  return "either";
}

function partition<T>(
  values: T[],
  partitioner: (value: T) => Partition,
): Partitioned<T> {
  const result: Partitioned<T> = {
    event: [],
    session: [],
    either: [],
    other: [],
  };
  for (const value of values) result[partitioner(value)].push(value);
  return result;
}

export const partitionDimensions = (query: DecisionQuery) =>
  partition(query.dimensions, dimensionPartition);

const filterDimensions = (query: DecisionQuery) =>
  partition(dimensionsUsedInFilters(query.filters), dimensionPartition);

export const eventsJoinSessions = (query: DecisionQuery) =>
  dimensionsUsedInFilters(query.filters).some(
    (d) => dimensionPartition(d) === "session",
  ) || query.dimensions.some((d) => dimensionPartition(d) === "session");

export const sessionsJoinEvents = (query: DecisionQuery) =>
  dimensionsUsedInFilters(query.filters).some(
    (d) => dimensionPartition(d) === "event",
  );

export type TableType = "events" | "sessions" | "sessions_smeared";

const SMEARABLE = new Set<Metric>(["visitors", "visits"]);

function smear(
  entry: [TableType, Metric[]],
  query: DecisionQuery,
): [TableType, Metric[]][] {
  const [table, metrics] = entry;
  const timeSlotted =
    query.dimensions.includes("time:minute") ||
    query.dimensions.includes("time:hour");
  if (
    table !== "sessions" ||
    !timeSlotted ||
    filteringOnDimension(query.filters, "event:goal")
  )
    return [entry];
  return [
    ["sessions", metrics.filter((m) => !SMEARABLE.has(m))],
    ["sessions_smeared", metrics.filter((m) => SMEARABLE.has(m))],
  ];
}

export function partitionMetrics(
  requested: Metric[],
  query: DecisionQuery,
): [TableType, Metric[]][] {
  const metrics = partition(requested, (metric) =>
    metricPartition(query, metric),
  );
  const filters = filterDimensions(query);
  const dimensions = partitionDimensions(query);
  const empty = (list: unknown[]) => list.length === 0;

  let tables: [TableType, Metric[]][];
  if (empty(metrics.event) && empty(filters.event) && empty(dimensions.event))
    tables = [["sessions", [...metrics.session, ...metrics.either]]];
  else if (
    empty(metrics.session) &&
    empty(filters.session) &&
    empty(dimensions.session)
  )
    tables = [["events", [...metrics.event, ...metrics.either]]];
  else if (empty(metrics.event) && empty(dimensions.event))
    tables = [["sessions", [...metrics.session, ...metrics.either]]];
  else if (empty(metrics.session) && empty(dimensions.session))
    tables = [["events", [...metrics.event, ...metrics.either]]];
  else
    tables = [
      ["events", [...metrics.event, ...metrics.either]],
      ["sessions", metrics.session],
    ];

  return tables
    .flatMap((entry) => smear(entry, query))
    .filter(([, list]) => list.length > 0);
}

const list = (values: string[]) => values.map((v) => `\`${v}\``).join(", ");

export function validateNoMetricsDimensionsConflict(query: Query) {
  const metrics = partition(query.metrics, (metric) =>
    metricPartition(query, metric),
  );
  const dimensions = partitionDimensions(query);
  const eventOnly = dimensions.event;
  if (
    eventOnly.includes("event:page") &&
    eventOnly.every((d) => d === "event:page" || d === "event:hostname")
  )
    return;
  if (metrics.session.length > 0 && eventOnly.length > 0)
    throw new QueryError(
      "invalid_metrics",
      `Session metric(s) ${list(metrics.session)} cannot be queried along with event dimension(s) ${list(eventOnly)}`,
    );
  if (metrics.event.length > 0 && dimensions.session.length > 0)
    throw new QueryError(
      "invalid_metrics",
      `Event metric(s) ${list(metrics.event)} cannot be queried along with session dimension(s) ${list(dimensions.session)}`,
    );
}

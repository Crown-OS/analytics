import { toplevelFilter } from "../query/filters";
import {
  eventsJoinSessions,
  partitionDimensions,
  sessionsJoinEvents,
} from "../query/table-decider";
import type { Metric, Query } from "../query/types";
import { dimensionExpression, timeExpression } from "./columns";
import { derivedNameFilter, goalJoin } from "./goals";
import { lit } from "./literal";
import { entryPageCondition, whereClause } from "./where";

export const dimAlias = (index: number) => `d${index}`;

export const dimAliases = (query: Query) =>
  query.dimensions.map((_, i) => dimAlias(i));

const groupBy = (query: Query) =>
  query.dimensions.length ? ` GROUP BY ${dimAliases(query).join(", ")}` : "";

function eventMetric(metric: Metric): string[] {
  switch (metric) {
    case "visitors":
      return ["count(DISTINCT e.user_id) AS visitors"];
    case "visits":
      return ["count(DISTINCT e.session_id) AS visits"];
    case "pageviews":
      return ["count(CASE WHEN e.name = 'pageview' THEN 1 END) AS pageviews"];
    case "events":
      return ["count(CASE WHEN e.name != 'engagement' THEN 1 END) AS events"];
    case "time_on_page":
      return [
        "coalesce(sum(e.et), 0) / 1000.0 AS __top_total",
        "count(DISTINCT CASE WHEN e.sd IS NOT NULL THEN e.session_id END) AS __top_visits",
      ];
    default:
      return [];
  }
}

function sessionMetric(metric: Metric, query: Query): string[] {
  const smeared = query.smearSessionMetrics;
  switch (metric) {
    case "visitors":
      return ["count(DISTINCT s.user_id) AS visitors"];
    case "visits":
      return [
        smeared ? "count(DISTINCT s.id) AS visits" : "count(*) AS visits",
      ];
    case "pageviews":
      return ["coalesce(sum(s.pageviews), 0) AS pageviews"];
    case "events":
      return ["coalesce(sum(s.events), 0) AS events"];
    case "bounce_rate": {
      const condition = entryPageCondition(
        toplevelFilter(query.filters, "event:page"),
      );
      return [
        `CAST(coalesce(round(100.0 * sum(CASE WHEN ${condition} THEN s.is_bounce ELSE 0 END) / nullif(count(CASE WHEN ${condition} THEN 1 END), 0)), 0) AS INTEGER) AS bounce_rate`,
      ];
    }
    case "visit_duration":
      return [
        "CAST(coalesce(round(sum(s.duration) * 1.0 / nullif(count(*), 0)), 0) AS INTEGER) AS visit_duration",
      ];
    case "views_per_visit":
      return [
        "coalesce(round(sum(s.pageviews) * 1.0 / nullif(count(*), 0), 2), 0) AS views_per_visit",
      ];
    case "exit_rate":
      return ["count(*) AS __visits"];
    default:
      return [];
  }
}

const unique = (items: string[]) => [...new Set(items)];

export function baseEventsFrom(query: Query, extraJoins: string[] = []) {
  const sessionDimensions = partitionDimensions(query).session;
  const joins: string[] = [...extraJoins];
  const where = [whereClause("events", query)];
  const derived = derivedNameFilter(query);
  if (derived) where.push(derived);
  if (sessionDimensions.length > 0)
    joins.push(
      `JOIN sessions s ON s.id = e.session_id AND ${whereClause("sessions", query)}`,
    );
  else if (eventsJoinSessions(query))
    where.push(
      `e.session_id IN (SELECT s.id FROM sessions s WHERE ${whereClause("sessions", query)})`,
    );
  if (query.dimensions.includes("event:goal")) joins.push(goalJoin(query));
  if (query.dimensions.includes("event:prop_key"))
    joins.push("JOIN json_each(e.props) pk");
  return `FROM events e ${joins.join(" ")} WHERE ${where.join(" AND ")}`;
}

function selectList(dims: string[], metrics: string[]) {
  return (
    [...dims.map((expr, i) => `${expr} AS ${dimAlias(i)}`), ...metrics].join(
      ", ",
    ) || "1 AS __empty"
  );
}

export function eventsTableSql(query: Query) {
  const dims = query.dimensions.map((d) =>
    dimensionExpression(d, "events", query),
  );
  const metrics = unique(query.metrics.flatMap(eventMetric));
  return `SELECT ${selectList(dims, metrics)} ${baseEventsFrom(query)}${groupBy(query)}`;
}

function sessionsFrom(query: Query) {
  const where = [whereClause("sessions", query)];
  if (sessionsJoinEvents(query)) {
    const derived = derivedNameFilter(query);
    where.push(
      `s.id IN (SELECT e.session_id FROM events e WHERE ${whereClause("events", query)}${derived ? ` AND ${derived}` : ""})`,
    );
  }
  return where.join(" AND ");
}

export function sessionsTableSql(query: Query) {
  const dims = query.dimensions.map((d) =>
    dimensionExpression(d, "sessions", query),
  );
  const metrics = unique(query.metrics.flatMap((m) => sessionMetric(m, query)));
  return `SELECT ${selectList(dims, metrics)} FROM sessions s WHERE ${sessionsFrom(query)}${groupBy(query)}`;
}

function bucketStep(query: Query) {
  return query.dimensions.includes("time:minute") ? 60 : 3600;
}

export function smearedSessionsTableSql(query: Query) {
  const step = bucketStep(query);
  const { first, last } = query.range;
  const start = first - (first % step);
  const buckets = `(WITH RECURSIVE bk(b) AS (SELECT ${start} UNION ALL SELECT b + ${step} FROM bk WHERE b + ${step} <= ${last}) SELECT b FROM bk) bk`;
  const dims = query.dimensions.map((d) =>
    d === "time:minute" || d === "time:hour"
      ? timeExpression(d, "bk.b", query)
      : dimensionExpression(d, "sessions", query),
  );
  const metrics = unique(query.metrics.flatMap((m) => sessionMetric(m, query)));
  const overlap = `max(s.start, ${lit(first)}) <= bk.b + ${step - 1} AND min(s.ts, ${lit(last)}) >= bk.b`;
  return `SELECT ${selectList(dims, metrics)} FROM sessions s JOIN ${buckets} ON ${overlap} WHERE ${sessionsFrom(query)}${groupBy(query)}`;
}

import { goalType, hasCustomProps } from "../goals";
import { removeIgnoredInTotals } from "../query/filters";
import type { Filter, Metric, Query } from "../query/types";
import { dbValue, filterColumn, labeledColumn } from "../sql/columns";
import { lit, litList } from "../sql/literal";
import type { SplitPart } from "../sql/split";
import { dimAlias, dimAliases } from "../sql/table-sql";
import { addDays, dayEnd, dayStart, toDay } from "../time/dates";
import {
  type Dimset,
  dimsetSelect,
  EVENT_NAME,
  EVENT_PAGE,
  EVENT_TOTAL,
  propDimset,
  SESSION_DIMSETS,
} from "./dimsets";

const ROW_COLUMNS =
  "day, v0, v1, v2, visitors, visits, pageviews, events, bounces, duration, top_ms, top_visits, sd_sum, sd_visits, visits AS bounce_visits, 0 AS imported";
const IMPORTED_COLUMNS =
  "day, v0, v1, v2, visitors, visits, pageviews, events, 0 AS bounces, 0 AS duration, 0 AS top_ms, 0 AS top_visits, 0 AS sd_sum, 0 AS sd_visits, 0 AS bounce_visits, 1 AS imported";

export const IMPORTED_DIMSETS = new Set([
  "s:",
  "e:",
  "s:visit:source",
  "s:visit:referrer",
  "s:visit:channel",
  "s:visit:entry_page",
  "s:visit:country",
  "s:visit:browser",
  "s:visit:os",
  "s:visit:device",
  "e:event:page",
]);

const ROLLUP_TIME = new Set(["time:day", "time:week", "time:month"]);

const SESSION_METRICS = new Set<Metric>([
  "visitors",
  "visits",
  "pageviews",
  "events",
  "bounce_rate",
  "visit_duration",
  "views_per_visit",
  "percentage",
  "exit_rate",
]);
const EVENT_METRICS = new Set<Metric>([
  "visitors",
  "visits",
  "pageviews",
  "events",
  "percentage",
]);

export type Plan = {
  dimset: Dimset;
  days: [string, string];
  through: string | null;
  goalNames: string[] | null;
  imported: { first: string; last: string } | null;
};

function rollupDays(query: Query): [string, string] | null {
  const { first, last } = query.range;
  if (first % 86400 !== 0) return null;
  if (last % 86400 !== 86399 && last < query.now) return null;
  const lastDay = toDay(Math.min(last, query.now));
  return [toDay(first), lastDay];
}

function sessionDimset(dimensions: string[]) {
  return SESSION_DIMSETS.filter((d) =>
    dimensions.every((dim) => d.dimensions.includes(dim)),
  ).sort((a, b) => a.dimensions.length - b.dimensions.length)[0];
}

function eventDimset(
  query: Query,
  dimensions: string[],
): { dimset: Dimset; goalNames: string[] | null } | null {
  if (dimensions.length === 0) return { dimset: EVENT_TOTAL, goalNames: null };
  if (dimensions.length !== 1) return null;
  const [dimension] = dimensions as [string];
  if (dimension === "event:page")
    return { dimset: EVENT_PAGE, goalNames: null };
  if (dimension.startsWith("event:props:"))
    return { dimset: propDimset(dimension.slice(12)), goalNames: null };
  if (dimension !== "event:goal") return null;
  const goals = query.goals.matching;
  if (goals.some((goal) => goalType(goal) !== "event" || hasCustomProps(goal)))
    return null;
  return {
    dimset: EVENT_NAME,
    goalNames: goals.map((goal) => goal.eventName as string),
  };
}

function metricsSupported(part: SplitPart, dimset: Dimset) {
  return part.query.metrics.every((metric) => {
    if (part.table === "sessions")
      return (
        SESSION_METRICS.has(metric) &&
        (metric !== "exit_rate" || dimset.name === "s:visit:exit_page")
      );
    if (metric === "time_on_page" || metric === "scroll_depth")
      return dimset === EVENT_PAGE;
    if (metric === "conversion_rate") return dimset === EVENT_NAME;
    return EVENT_METRICS.has(metric);
  });
}

function goalNameFor(query: Query, label: string) {
  return (
    query.goals.all.find((goal) => goal.displayName === label)?.eventName ??
    null
  );
}

function valueCondition(
  filter: Filter,
  plan: Plan,
  query: Query,
): string | null {
  switch (filter.kind) {
    case "leaf": {
      if (filter.op !== "is" && filter.op !== "is_not") return null;
      const dimension =
        filter.dimension === "event:goal" && plan.goalNames
          ? "event:name"
          : filter.dimension;
      const index = plan.dimset.dimensions.indexOf(dimension);
      if (index < 0) return null;
      const column = filterColumn(dimension) ?? "";
      const values = filter.clauses.map((clause) =>
        filter.dimension === "event:goal"
          ? (goalNameFor(query, String(clause)) ?? "\u0000")
          : String(dbValue(column, clause)),
      );
      const insensitive = filter.modifiers?.case_sensitive === false;
      const expr = insensitive ? `lower(r.v${index})` : `r.v${index}`;
      const list = values.length
        ? litList(insensitive ? values.map((v) => v.toLowerCase()) : values)
        : null;
      const condition = list ? `${expr} IN ${list}` : "0";
      return filter.op === "is" ? condition : `NOT (${condition})`;
    }
    case "and":
    case "or": {
      const parts = filter.filters.map((f) => valueCondition(f, plan, query));
      if (parts.some((p) => p === null)) return null;
      return parts.length
        ? `(${parts.join(filter.kind === "and" ? " AND " : " OR ")})`
        : filter.kind === "and"
          ? "1"
          : "0";
    }
    case "not": {
      const inner = valueCondition(filter.filter, plan, query);
      return inner === null ? null : `NOT (${inner})`;
    }
    case "ignore_in_totals":
      return valueCondition(filter.filter, plan, query);
    default:
      return null;
  }
}

function conditions(filters: Filter[], plan: Plan, query: Query) {
  const parts = filters.map((f) => valueCondition(f, plan, query));
  return parts.some((p) => p === null) ? null : (parts as string[]);
}

export function rollupSource(
  dimset: Dimset,
  [from, to]: [string, string],
  through: string | null,
  imported: { first: string; last: string } | null = null,
) {
  const storedTo = through && through < to ? through : to;
  const sources: string[] = [];
  if (through && through >= from)
    sources.push(
      `SELECT ${ROW_COLUMNS} FROM rollups WHERE dimset = ${lit(dimset.name)} AND day >= ${lit(from)} AND day <= ${lit(storedTo)}`,
    );
  const liveFrom = through && through >= from ? addDays(through, 1) : from;
  if (liveFrom <= to)
    sources.push(
      `SELECT ${ROW_COLUMNS} FROM (${dimsetSelect(dimset, dayStart(liveFrom), dayEnd(to))})`,
    );
  const importedFrom =
    imported && imported.first > from ? imported.first : from;
  const importedTo = imported && imported.last < to ? imported.last : to;
  if (imported && importedFrom <= importedTo)
    sources.push(
      `SELECT ${IMPORTED_COLUMNS} FROM imported WHERE dimset = ${lit(dimset.name)} AND day >= ${lit(importedFrom)} AND day <= ${lit(importedTo)}`,
    );
  return sources.length
    ? `(${sources.join(" UNION ALL ")})`
    : `(SELECT ${ROW_COLUMNS} FROM rollups WHERE 0)`;
}

function dimensionExpression(dimension: string, plan: Plan, query: Query) {
  if (dimension === "time:day") return "r.day";
  if (dimension === "time:month") return "strftime('%Y-%m-01', r.day)";
  if (dimension === "time:week")
    return `max(date(r.day, 'weekday 0', '-6 days'), ${lit(toDay(query.range.first))})`;
  if (dimension === "event:goal") {
    const cases = query.goals.matching.map(
      (goal, i) => `WHEN ${lit(goal.eventName as string)} THEN ${i + 1}`,
    );
    return cases.length ? `CASE r.v0 ${cases.join(" ")} END` : "NULL";
  }
  const index = plan.dimset.dimensions.indexOf(dimension);
  const value = `r.v${index}`;
  if (dimension === "visit:city") return `CAST(${value} AS INTEGER)`;
  if (dimension.startsWith("visit:"))
    return labeledColumn(value, filterColumn(dimension) ?? "");
  return value;
}

function baseMetric(metric: Metric): string[] {
  switch (metric) {
    case "visitors":
    case "visits":
    case "pageviews":
    case "events":
      return [`coalesce(sum(r.${metric}), 0) AS ${metric}`];
    case "bounce_rate":
      return [
        "CASE WHEN sum(r.bounce_visits) > 0 THEN CAST(round(100.0 * sum(r.bounces) / sum(r.bounce_visits)) AS INTEGER) WHEN max(r.imported) = 1 THEN NULL ELSE 0 END AS bounce_rate",
      ];
    case "visit_duration":
      return [
        "CASE WHEN sum(r.bounce_visits) > 0 THEN CAST(round(sum(r.duration) * 1.0 / sum(r.bounce_visits)) AS INTEGER) WHEN max(r.imported) = 1 THEN NULL ELSE 0 END AS visit_duration",
      ];
    case "views_per_visit":
      return [
        "coalesce(round(sum(r.pageviews) * 1.0 / nullif(sum(r.visits), 0), 2), 0) AS views_per_visit",
      ];
    case "time_on_page":
      return [
        "CASE WHEN sum(r.top_visits) > 0 THEN CAST(round(sum(r.top_ms) / 1000.0 / sum(r.top_visits)) AS INTEGER) END AS time_on_page",
      ];
    case "scroll_depth":
      return [
        "CASE WHEN sum(r.sd_visits) > 0 THEN CAST(round(sum(r.sd_sum) * 1.0 / sum(r.sd_visits)) AS INTEGER) END AS scroll_depth",
      ];
    case "exit_rate":
      return ["sum(r.visits) AS __visits"];
    default:
      return [];
  }
}

export function plan(
  part: SplitPart,
  withImports = part.query.imports.included,
): Plan | null {
  const query = part.query;
  const through = query.rollupThrough;
  if (through === undefined || part.table === "sessions_smeared") return null;
  const days = rollupDays(query);
  if (!days) return null;
  if (!withImports && (through === null || through < days[0])) return null;
  const time = query.dimensions.filter((d) => d.startsWith("time"));
  if (time.some((d) => !ROLLUP_TIME.has(d)) || time.length > 1) return null;
  const dimensions = query.dimensions.filter((d) => !d.startsWith("time"));
  let chosen: { dimset: Dimset; goalNames: string[] | null } | null;
  if (part.table === "sessions") {
    const dimset = sessionDimset(dimensions);
    chosen = dimset ? { dimset, goalNames: null } : null;
  } else chosen = eventDimset(query, dimensions);
  if (!chosen || !metricsSupported(part, chosen.dimset)) return null;
  const imported = withImports ? query.imports.available : null;
  return { ...chosen, days, through, imported };
}

export const planConditions = (part: SplitPart, p: Plan) => ({
  where: conditions(part.query.filters, p, part.query),
  totals: conditions(removeIgnoredInTotals(part.query.filters), p, part.query),
});

export function rollupPartSql(part: SplitPart): string | null {
  const query = part.query;
  const p = plan(part);
  if (!p) return null;
  const { where, totals } = planConditions(part, p);
  if (!where || !totals) return null;
  if (p.goalNames)
    where.push(p.goalNames.length ? `r.v0 IN ${litList(p.goalNames)}` : "0");

  const source = rollupSource(p.dimset, p.days, p.through, p.imported);
  const aliases = dimAliases(query);
  const dims = query.dimensions.map(
    (d, i) => `${dimensionExpression(d, p, query)} AS ${dimAlias(i)}`,
  );
  const metrics = [...new Set(query.metrics.flatMap(baseMetric))];
  const groupBy = aliases.length ? ` GROUP BY ${aliases.join(", ")}` : "";
  const whereSql = where.length ? ` WHERE ${where.join(" AND ")}` : "";
  const base = `SELECT ${[...dims, ...metrics].join(", ") || "1 AS __empty"} FROM ${source} r${whereSql}${groupBy}`;

  const joins: string[] = [];
  const columns = aliases.map((a) => `b.${a} AS ${a}`);
  const eventTotals = () =>
    `(SELECT sum(r.visitors) AS tv FROM ${rollupSource(EVENT_TOTAL, p.days, p.through, p.imported)} r)`;
  for (const metric of query.metrics) {
    if (metric === "percentage") {
      const total =
        query.filters.length === 0 || totals.length === 0
          ? eventTotals()
          : `(SELECT sum(r.visitors) AS tv FROM ${source} r WHERE ${totals.join(" AND ")})`;
      joins.push(`CROSS JOIN ${total} pt`);
      columns.push(
        "CASE WHEN pt.tv > 0 THEN round(b.visitors * 100.0 / pt.tv, 2) END AS percentage",
      );
    } else if (metric === "conversion_rate") {
      joins.push(`CROSS JOIN ${eventTotals()} ct`);
      columns.push(
        "CASE WHEN ct.tv > 0 THEN round(b.visitors * 100.0 / ct.tv, 2) ELSE 0 END AS conversion_rate",
      );
    } else if (metric === "exit_rate") {
      const exit = dimAlias(query.dimensions.indexOf("visit:exit_page"));
      joins.push(
        `LEFT JOIN (SELECT r.v0 AS page, sum(r.pageviews) AS pageviews FROM ${rollupSource(EVENT_PAGE, p.days, p.through, p.imported)} r GROUP BY r.v0) xp ON xp.page = b.${exit}`,
      );
      columns.push(
        "CASE WHEN xp.pageviews > 0 THEN round(b.__visits * 100.0 / xp.pageviews, 1) END AS exit_rate",
      );
    } else columns.push(`b.${metric} AS ${metric}`);
  }
  return `SELECT ${columns.join(", ")} FROM (${base}) b ${joins.join(" ")}`;
}

import { removeIgnoredInTotals, removeToplevelFilters } from "../query/filters";
import type { Metric, Query } from "../query/types";
import { dimensionExpression } from "./columns";
import { baseEventsFrom, dimAlias, dimAliases } from "./table-sql";

export type SqlBuilder = (query: Query) => string;

const totalsQuery = (query: Query): Query => ({
  ...query,
  filters: removeIgnoredInTotals(query.filters),
  dimensions: [],
  pagination: null,
});

const withoutGoalFilters = (query: Query): Query => ({
  ...query,
  filters: removeToplevelFilters(query.filters, ["event:goal", "event:props"]),
  goals: { ...query.goals, matching: [] },
});

const totalVisitors = (query: Query, name: string) =>
  `CROSS JOIN (SELECT count(DISTINCT e.user_id) AS tv ${baseEventsFrom(query)}) ${name}`;

const joinOn = (left: string, right: string, aliases: string[]) =>
  aliases.length
    ? aliases.map((a) => `${left}.${a} IS ${right}.${a}`).join(" AND ")
    : "1";

function scrollDepthSql(query: Query) {
  const dims = query.dimensions.map(
    (d, i) => `${dimensionExpression(d, "events", query)} AS ${dimAlias(i)}`,
  );
  const aliases = dimAliases(query);
  const inner = `SELECT ${[...dims, "e.session_id AS sid", "max(e.sd) AS depth"].join(", ")} ${baseEventsFrom(query)} AND e.sd IS NOT NULL AND e.sd <= 100 GROUP BY ${[...aliases, "e.session_id"].join(", ")}`;
  const outer = [...aliases, "sum(depth) AS total", "count(*) AS visits"].join(
    ", ",
  );
  return `SELECT ${outer} FROM (${inner})${aliases.length ? ` GROUP BY ${aliases.join(", ")}` : ""}`;
}

type Wrapped = { joins: string[]; columns: string[] };

export function wrapSpecialMetrics(
  base: string,
  query: Query,
  build: SqlBuilder,
) {
  const aliases = dimAliases(query);
  const wrapped: Wrapped = {
    joins: [],
    columns: aliases.map((a) => `b.${a} AS ${a}`),
  };

  for (const metric of query.metrics)
    wrapped.columns.push(...metricColumns(metric, query, build, wrapped));
  return `SELECT ${wrapped.columns.join(", ")} FROM (${base}) b ${wrapped.joins.join(" ")}`;
}

function metricColumns(
  metric: Metric,
  query: Query,
  build: SqlBuilder,
  wrapped: Wrapped,
): string[] {
  const aliases = dimAliases(query);
  switch (metric) {
    case "percentage":
      wrapped.joins.push(totalVisitors(totalsQuery(query), "pt"));
      return [
        "CASE WHEN pt.tv > 0 THEN round(b.visitors * 100.0 / pt.tv, 2) END AS percentage",
      ];
    case "conversion_rate":
      wrapped.joins.push(
        totalVisitors(totalsQuery(withoutGoalFilters(query)), "ct"),
      );
      return [
        "CASE WHEN ct.tv > 0 THEN round(b.visitors * 100.0 / ct.tv, 2) ELSE 0 END AS conversion_rate",
      ];
    case "group_conversion_rate": {
      const groupTotals: Query = {
        ...withoutGoalFilters(query),
        filters: removeIgnoredInTotals(withoutGoalFilters(query).filters),
        metrics: ["visitors"],
        orderBy: [],
        pagination: null,
      };
      wrapped.joins.push(
        `LEFT JOIN (${build(groupTotals)}) gt ON ${joinOn("b", "gt", aliases)}`,
      );
      return [
        "coalesce(gt.visitors, 0) AS total_visitors",
        "CASE WHEN gt.visitors > 0 THEN round(b.visitors * 100.0 / gt.visitors, 2) ELSE 0 END AS group_conversion_rate",
      ];
    }
    case "scroll_depth":
      wrapped.joins.push(
        `LEFT JOIN (${scrollDepthSql(query)}) sc ON ${joinOn("b", "sc", aliases)}`,
      );
      return [
        "CASE WHEN sc.visits > 0 THEN CAST(round(sc.total * 1.0 / sc.visits) AS INTEGER) END AS scroll_depth",
      ];
    case "exit_rate": {
      const pageviews: Query = {
        ...query,
        filters: removeIgnoredInTotals(
          removeToplevelFilters(query.filters, ["visit:exit_page"]),
        ),
        pagination: null,
        orderBy: [],
        metrics: ["pageviews"],
        dimensions: ["event:page"],
      };
      const exitAlias = dimAlias(query.dimensions.indexOf("visit:exit_page"));
      wrapped.joins.push(
        `LEFT JOIN (${build(pageviews)}) xp ON b.${exitAlias} = xp.${dimAlias(0)}`,
      );
      return [
        "CASE WHEN xp.pageviews > 0 THEN round(b.__visits * 100.0 / xp.pageviews, 1) END AS exit_rate",
      ];
    }
    case "time_on_page":
      return [
        "CASE WHEN b.__top_visits > 0 THEN CAST(round(b.__top_total / b.__top_visits) AS INTEGER) END AS time_on_page",
      ];
    case "total_visitors":
      return [];
    default:
      return [`b.${metric} AS ${metric}`];
  }
}

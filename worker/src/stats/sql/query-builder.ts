import type { Metric, Query } from "../query/types";
import { rollupPartSql } from "../rollup/rollup-sql";
import { wrapSpecialMetrics } from "./special-metrics";
import { type SplitPart, split } from "./split";
import {
  dimAlias,
  dimAliases,
  eventsTableSql,
  sessionsTableSql,
  smearedSessionsTableSql,
} from "./table-sql";

const NULLABLE_METRICS = new Set<Metric>([
  "percentage",
  "scroll_depth",
  "time_on_page",
  "exit_rate",
]);

function partSql(part: SplitPart) {
  const rollup = rollupPartSql(part);
  if (rollup) return rollup;
  const base =
    part.table === "events"
      ? eventsTableSql(part.query)
      : part.table === "sessions"
        ? sessionsTableSql(part.query)
        : smearedSessionsTableSql(part.query);
  return wrapSpecialMetrics(base, part.query, buildSql);
}

const partColumns = (part: SplitPart) => [
  ...part.query.metrics,
  ...(part.query.metrics.includes("group_conversion_rate")
    ? (["total_visitors"] as Metric[])
    : []),
];

function joinParts(parts: SplitPart[], query: Query) {
  if (parts.length === 1) return partSql(parts[0] as SplitPart);
  const aliases = dimAliases(query);
  const full = query.joinType === "full";
  const dims = aliases.map((a) =>
    full
      ? `coalesce(${parts.map((_, i) => `t${i}.${a}`).join(", ")}) AS ${a}`
      : `t0.${a} AS ${a}`,
  );
  const seen = new Set<string>();
  const metrics = parts.flatMap((part, i) =>
    partColumns(part)
      .filter((metric) => !seen.has(metric) && seen.add(metric))
      .map((metric) =>
        (i > 0 || full) && !NULLABLE_METRICS.has(metric)
          ? `CASE WHEN t${i}.__row IS NULL THEN 0 ELSE t${i}.${metric} END AS ${metric}`
          : `t${i}.${metric} AS ${metric}`,
      ),
  );
  const joinType = full ? "FULL JOIN" : "LEFT JOIN";
  const from = parts
    .map((part, i) => {
      const sql = `(SELECT *, 1 AS __row FROM (${partSql(part)})) t${i}`;
      if (i === 0) return sql;
      const left = (a: string) =>
        full && i > 1
          ? `coalesce(${parts
              .slice(0, i)
              .map((_, j) => `t${j}.${a}`)
              .join(", ")})`
          : `t0.${a}`;
      const on = aliases.length
        ? aliases.map((a) => `${left(a)} = t${i}.${a}`).join(" AND ")
        : "1";
      return `${joinType} ${sql} ON ${on}`;
    })
    .join(" ");
  return `SELECT ${[...dims, ...metrics].join(", ")} FROM ${from}`;
}

function orderClause(query: Query) {
  const entries = (query.orderBy ?? []).map(([value, direction]) => {
    const index = query.dimensions.indexOf(value);
    const column = index >= 0 ? dimAlias(index) : value;
    return `${column} ${direction.toUpperCase()} NULLS LAST`;
  });
  if (entries.length === 0) return "";
  const ordered = new Set((query.orderBy ?? []).map(([value]) => value));
  const tiebreakers = query.dimensions
    .map((d, i) => (ordered.has(d) ? null : `${dimAlias(i)} ASC`))
    .filter((entry): entry is string => entry !== null);
  return ` ORDER BY ${[...entries, ...tiebreakers].join(", ")}`;
}

const paginationClause = (query: Query) =>
  query.pagination
    ? ` LIMIT ${query.pagination.limit} OFFSET ${query.pagination.offset}`
    : "";

export function buildSql(query: Query): string {
  const joined = joinParts(split(query), query);
  return `SELECT * FROM (${joined})${orderClause(query)}${paginationClause(query)}`;
}

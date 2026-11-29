import { transformFilters, traverse } from "../query/filters";
import {
  type Filter,
  type LeafFilter,
  type Query,
  QueryError,
  type TimeRange,
} from "../query/types";
import {
  filterColumn,
  isSessionOnlyVisitKey,
  propExists,
  propValue,
} from "./columns";
import { timeCondition } from "./where";

const isRegexLeaf = (filter: LeafFilter) =>
  (filter.op === "matches" || filter.op === "matches_not") &&
  filter.dimension !== "event:goal";

function valuesSql(filter: LeafFilter, range: TimeRange) {
  const { dimension } = filter;
  if (dimension.startsWith("event:props:")) {
    const key = dimension.slice(12);
    return `SELECT DISTINCT ${propValue("e", key)} AS v FROM events e WHERE ${timeCondition("events", range)} AND ${propExists("e", key)}`;
  }
  const column = filterColumn(dimension);
  if (!column) return null;
  if (
    dimension.startsWith("visit:") &&
    isSessionOnlyVisitKey(dimension.slice(6))
  )
    return `SELECT DISTINCT s.${column} AS v FROM sessions s WHERE ${timeCondition("sessions", range)}`;
  return `SELECT DISTINCT e.${column} AS v FROM events e WHERE ${timeCondition("events", range)}`;
}

function compile(filter: LeafFilter) {
  try {
    return filter.clauses.map((clause) => new RegExp(String(clause)));
  } catch {
    throw new QueryError(
      "invalid_filters",
      `Invalid regular expression in filter on ${filter.dimension}`,
    );
  }
}

const spanning = (ranges: TimeRange[]): TimeRange => ({
  first: Math.min(...ranges.map((r) => r.first)),
  last: Math.max(...ranges.map((r) => r.last)),
});

export async function resolveRegexFilters(
  db: D1Database,
  query: Query,
): Promise<Filter[]> {
  const leaves = traverse(query.filters)
    .map(([leaf]) => leaf)
    .filter(isRegexLeaf);
  if (leaves.length === 0) return query.filters;

  const range = spanning([
    query.range,
    ...(query.comparisonRange ? [query.comparisonRange] : []),
  ]);
  const statements = leaves.map(
    (leaf) => valuesSql(leaf, range) ?? "SELECT NULL AS v WHERE 0",
  );
  const results = await db.batch<{ v: string | number | null }>(
    statements.map((sql) => db.prepare(sql)),
  );
  const resolved = new Map<LeafFilter, string[]>();
  leaves.forEach((leaf, i) => {
    const patterns = compile(leaf);
    const values = (results[i]?.results ?? [])
      .map((row) => row.v)
      .filter((v): v is string | number => v !== null)
      .map(String);
    resolved.set(
      leaf,
      values.filter((value) => patterns.some((p) => p.test(value))),
    );
  });
  return transformFilters(query.filters, (filter) =>
    filter.kind === "leaf" && resolved.has(filter)
      ? [{ ...filter, resolved: resolved.get(filter) }]
      : null,
  );
}

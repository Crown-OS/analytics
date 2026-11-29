import type { Filter, LeafFilter, Query, TimeRange } from "../query/types";
import {
  alias,
  dbValue,
  filterColumn,
  isSessionOnlyVisitKey,
  NO_REF_COLUMNS,
  propExists,
  propValue,
  type Table,
} from "./columns";
import { goalFilterCondition } from "./goals";
import { lit, litList } from "./literal";
import { pageGlobs } from "./patterns";

export const SESSION_LOOKBACK_SECONDS = 86400;
const NO_REF = "Direct / None";

const and = (conditions: string[]) =>
  conditions.length ? conditions.join(" AND ") : "1";
const or = (conditions: string[]) =>
  conditions.length ? `(${conditions.join(" OR ")})` : "0";
const not = (condition: string) => `NOT (${condition})`;

export function timeCondition(table: Table, range: TimeRange) {
  if (table === "events")
    return `e.ts >= ${range.first} AND e.ts <= ${range.last}`;
  return `s.start >= ${range.first - SESSION_LOOKBACK_SECONDS} AND s.start <= ${range.last} AND s.ts >= ${range.first}`;
}

const caseSensitive = (filter: LeafFilter) =>
  filter.modifiers?.case_sensitive !== false;

function inClause(
  expr: string,
  filter: LeafFilter,
  values: (string | number)[],
) {
  if (values.length === 0) return "0";
  if (caseSensitive(filter) || values.every((v) => typeof v === "number"))
    return `${expr} IN ${litList(values)}`;
  return `lower(${expr}) IN ${litList(values.map((v) => String(v).toLowerCase()))}`;
}

function containsClause(expr: string, filter: LeafFilter) {
  const clauses = filter.clauses.map(String);
  if (caseSensitive(filter))
    return or(clauses.map((c) => `instr(${expr}, ${lit(c)}) > 0`));
  return or(
    clauses.map((c) => `instr(lower(${expr}), ${lit(c.toLowerCase())}) > 0`),
  );
}

function matchesNoRef(filter: LeafFilter) {
  const sensitive = caseSensitive(filter);
  return filter.clauses.some((clause) =>
    sensitive
      ? NO_REF.includes(String(clause))
      : NO_REF.toLowerCase().includes(String(clause).toLowerCase()),
  );
}

const globClause = (expr: string, clauses: (string | number)[]) =>
  or(
    clauses.flatMap((clause) =>
      pageGlobs(String(clause)).map((g) => `${expr} GLOB ${lit(g)}`),
    ),
  );

function resolvedValues(filter: LeafFilter) {
  if (!filter.resolved) throw new Error("regex filter was not resolved");
  return filter.resolved;
}

function fieldCondition(
  column: string,
  expr: string,
  filter: LeafFilter,
): string {
  switch (filter.op) {
    case "is":
      return inClause(
        expr,
        filter,
        filter.clauses.map((c) => dbValue(column, c)),
      );
    case "is_not":
      return not(fieldCondition(column, expr, { ...filter, op: "is" }));
    case "contains": {
      const condition = containsClause(`CAST(${expr} AS TEXT)`, filter);
      return NO_REF_COLUMNS.has(column) && matchesNoRef(filter)
        ? `(${condition} OR ${expr} = '')`
        : condition;
    }
    case "contains_not":
      return not(fieldCondition(column, expr, { ...filter, op: "contains" }));
    case "matches_wildcard":
      return globClause(expr, filter.clauses);
    case "matches_wildcard_not":
      return not(globClause(expr, filter.clauses));
    case "matches":
      return `${expr} IN ${litList(resolvedValues(filter))}`;
    case "matches_not":
      return not(`${expr} IN ${litList(resolvedValues(filter))}`);
  }
}

function propCondition(
  t: string,
  key: string,
  filter: LeafFilter,
  column = "props",
) {
  const exists = propExists(t, key, column);
  const value = propValue(t, key, column);
  const noneIncluded = filter.clauses.includes("(none)");
  switch (filter.op) {
    case "is":
      return `((${exists} AND ${inClause(value, filter, filter.clauses)}) OR ${noneIncluded ? `NOT (${exists})` : "0"})`;
    case "is_not": {
      const notIn = not(inClause(value, filter, filter.clauses));
      return noneIncluded
        ? `(${exists} AND ${notIn})`
        : `((${exists} AND ${notIn}) OR NOT (${exists}))`;
    }
    case "contains":
      return `(${exists} AND ${containsClause(value, filter)})`;
    case "contains_not":
      return `(${exists} AND ${not(containsClause(value, filter))})`;
    case "matches_wildcard":
      return `(${exists} AND ${globClause(value, filter.clauses)})`;
    case "matches_wildcard_not":
      return `(${exists} AND ${not(globClause(value, filter.clauses))})`;
    case "matches":
      return `(${exists} AND ${value} IN ${litList(resolvedValues(filter))})`;
    case "matches_not":
      return `(${exists} AND ${value} NOT IN ${litList(resolvedValues(filter))})`;
  }
}

export const sessionIdColumn = (table: Table) =>
  table === "events" ? "e.session_id" : "s.id";

function leafCondition(table: Table, query: Query, filter: LeafFilter): string {
  const t = alias(table);
  const { dimension } = filter;
  if (table === "events") {
    if (dimension === "event:goal") return goalFilterCondition(query, filter);
    if (dimension.startsWith("event:props:"))
      return propCondition(t, dimension.slice(12), filter);
    if (
      dimension.startsWith("visit:") &&
      isSessionOnlyVisitKey(dimension.slice(6))
    )
      return "1";
  } else if (dimension.startsWith("event:")) return "1";

  const column = filterColumn(dimension);
  if (!column) return "0";
  return fieldCondition(column, `${t}.${column}`, filter);
}

export function filterCondition(
  table: Table,
  query: Query,
  filter: Filter,
): string {
  switch (filter.kind) {
    case "leaf":
      return leafCondition(table, query, filter);
    case "ignore_in_totals":
      return filterCondition(table, query, filter.filter);
    case "not":
      return not(filterCondition(table, query, filter.filter));
    case "and":
      return `(${and(filter.filters.map((f) => filterCondition(table, query, f)))})`;
    case "or":
      return or(filter.filters.map((f) => filterCondition(table, query, f)));
    case "has_done":
      return `${sessionIdColumn(table)} IN (SELECT e.session_id FROM events e WHERE ${timeCondition("events", query.range)} AND ${filterCondition("events", query, filter.filter)})`;
    case "has_not_done":
      return not(
        filterCondition(table, query, {
          kind: "has_done",
          filter: filter.filter,
        }),
      );
  }
}

export const whereClause = (table: Table, query: Query) =>
  and([
    timeCondition(table, query.range),
    ...query.filters.map((f) => filterCondition(table, query, f)),
  ]);

export function entryPageCondition(filter: LeafFilter | undefined) {
  if (!filter) return "1";
  return fieldCondition("entry_page", "s.entry_page", filter);
}

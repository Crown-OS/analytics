import type { Filter, ImportSkipReason, Query } from "../query/types";
import { split } from "../sql/split";
import { toDay } from "../time/dates";
import { timeDimension } from "../time/labels";
import { IMPORTED_DIMSETS, plan, planConditions } from "./rollup-sql";

const SUBDAILY = new Set(["time:hour", "time:minute"]);

function onOwnDimension(filter: Filter, dimensions: string[]): boolean {
  if (filter.kind === "ignore_in_totals") return true;
  return (
    filter.kind === "leaf" &&
    filter.op === "is_not" &&
    dimensions.includes(filter.dimension)
  );
}

function overlaps(query: Query) {
  const available = query.imports.available;
  if (!available) return false;
  return (
    toDay(query.range.first) <= available.last &&
    toDay(query.range.last) >= available.first
  );
}

const filtersSupported = (query: Query) =>
  query.filters.every((filter) => onOwnDimension(filter, query.dimensions));

const dimensionsSupported = (query: Query) =>
  split(query).every((part) => {
    const p = plan(part, true);
    if (!p || !IMPORTED_DIMSETS.has(p.dimset.name)) return false;
    const { where, totals } = planConditions(part, p);
    return where !== null && totals !== null;
  });

function skipReason(query: Query): ImportSkipReason | null {
  if (!query.imports.available) return "no_imported_data";
  if (query.range.first % 86400 !== 0 || !overlaps(query))
    return "out_of_range";
  if (SUBDAILY.has(timeDimension(query.dimensions) ?? ""))
    return "unsupported_interval";
  if (!filtersSupported(query)) return "unsupported_query";
  return dimensionsSupported(query) ? null : "no_imported_data";
}

export function decideImports(query: Query): Query {
  const reason = skipReason(query);
  return {
    ...query,
    imports: {
      ...query.imports,
      included: query.include.imports && reason === null,
      skipReason: reason,
    },
  };
}

import { parseFilters, transformFilters, traverse } from "./filters";
import { type Filter, QueryError } from "./types";

const MAX_SEGMENT_FILTERS = 10;

export type SegmentLoader = (ids: number[]) => Promise<Map<number, unknown>>;

function segmentIds(filters: Filter[]) {
  const ids = traverse(filters).flatMap(([filter]) =>
    filter.dimension === "segment" ? (filter.clauses as number[]) : [],
  );
  if (ids.length > MAX_SEGMENT_FILTERS)
    throw new QueryError(
      "invalid_filters",
      `Invalid filters. You can only use up to ${MAX_SEGMENT_FILTERS} segment filters in a query.`,
    );
  return [...new Set(ids)];
}

export async function resolveSegments(filters: Filter[], load: SegmentLoader) {
  const ids = segmentIds(filters);
  if (ids.length === 0) return filters;
  const raw = await load(ids);
  const segments = new Map<number, Filter[]>();
  for (const id of ids) {
    const data = raw.get(id);
    if (data === undefined)
      throw new QueryError(
        "invalid_filters",
        "Invalid filters. Some segments don't exist or aren't accessible.",
      );
    segments.set(id, parseFilters(data));
  }
  const replaced = transformFilters(filters, (filter) => {
    if (filter.kind !== "leaf" || filter.dimension !== "segment") return null;
    const trees = (filter.clauses as number[]).map(
      (id): Filter => ({ kind: "and", filters: segments.get(id) ?? [] }),
    );
    return trees.length === 1 ? trees : [{ kind: "or", filters: trees }];
  });
  return replaced.flatMap((filter) =>
    filter.kind === "and" ? filter.filters : [filter],
  );
}

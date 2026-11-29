import {
  type Clause,
  type Filter,
  type LeafFilter,
  type LeafOperator,
  QueryError,
} from "./types";

export const VISIT_PROPS = [
  "source",
  "channel",
  "referrer",
  "utm_medium",
  "utm_source",
  "utm_campaign",
  "utm_content",
  "utm_term",
  "screen",
  "device",
  "browser",
  "browser_version",
  "os",
  "os_version",
  "country",
  "region",
  "city",
  "country_name",
  "region_name",
  "city_name",
  "entry_page",
  "exit_page",
  "entry_page_hostname",
  "exit_page_hostname",
];

export const SESSION_ONLY_VISIT_PROPS = [
  "entry_page",
  "exit_page",
  "entry_page_hostname",
  "exit_page_hostname",
];

export const EVENT_PROPS = ["name", "page", "goal", "hostname"];

const LEAF_OPERATORS: LeafOperator[] = [
  "is",
  "is_not",
  "matches",
  "matches_not",
  "matches_wildcard",
  "matches_wildcard_not",
  "contains",
  "contains_not",
];

const show = (value: unknown) => JSON.stringify(value);

export function isValidFilterDimension(
  dimension: unknown,
): dimension is string {
  if (typeof dimension !== "string") return false;
  if (dimension.startsWith("event:props:"))
    return dimension.length > "event:props:".length;
  if (dimension.startsWith("event:"))
    return EVENT_PROPS.includes(dimension.slice(6));
  if (dimension.startsWith("visit:"))
    return VISIT_PROPS.includes(dimension.slice(6));
  return dimension === "segment";
}

const invalidFilter = (filter: unknown) =>
  new QueryError("invalid_filters", `Invalid filter '${show(filter)}'.`);

function parseClauses(
  filter: unknown[],
  op: string,
  dimension: string,
): Clause[] {
  const list = filter[2];
  if (!Array.isArray(list)) throw invalidFilter(filter);
  const allStrings = list.every((v) => typeof v === "string");
  const allIntegers = list.every((v) => Number.isInteger(v));
  if (dimension === "visit:city" && !allStrings && allIntegers) return list;
  if (
    dimension === "visit:country" &&
    allStrings &&
    (op === "is" || op === "is_not")
  ) {
    if (list.every((v) => [...(v as string)].length === 2)) return list;
    throw new QueryError(
      "invalid_filters",
      "Invalid visit:country filter, visit:country needs to be a valid 2-letter country code.",
    );
  }
  if (dimension === "segment" && allIntegers) return list;
  if (allStrings && dimension !== "segment") return list;
  throw invalidFilter(filter);
}

function parseModifiers(value: unknown) {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "object" || Array.isArray(value)) return undefined;
  const modifiers: { case_sensitive?: boolean } = {};
  const raw = value as Record<string, unknown>;
  if (typeof raw.case_sensitive === "boolean")
    modifiers.case_sensitive = raw.case_sensitive;
  return modifiers;
}

export function parseFilter(filter: unknown): Filter {
  if (!Array.isArray(filter) || typeof filter[0] !== "string")
    throw new QueryError(
      "invalid_filters",
      `Unknown operator for filter '${show(filter)}'.`,
    );
  const op = filter[0];
  if (op === "and" || op === "or") {
    if (!Array.isArray(filter[1])) throw invalidFilter(filter);
    return { kind: op, filters: parseFilters(filter[1]) };
  }
  if (op === "not" || op === "has_done" || op === "has_not_done")
    return { kind: op, filter: parseFilter(filter[1]) };
  if (!LEAF_OPERATORS.includes(op as LeafOperator))
    throw new QueryError(
      "invalid_filters",
      `Unknown operator for filter '${show(filter)}'.`,
    );
  const dimension = filter[1];
  if (!isValidFilterDimension(dimension)) throw invalidFilter(filter);
  const leaf: LeafFilter = {
    kind: "leaf",
    op: op as LeafOperator,
    dimension,
    clauses: parseClauses(filter, op, dimension),
  };
  const modifiers = parseModifiers(filter[3]);
  if (modifiers) leaf.modifiers = modifiers;
  return leaf;
}

export function parseFilters(filters: unknown): Filter[] {
  if (filters === undefined || filters === null) return [];
  if (!Array.isArray(filters))
    throw new QueryError(
      "invalid_filters",
      `Invalid filters '${show(filters)}'.`,
    );
  return filters.map(parseFilter);
}

type TraverseState = { depth: number; behavioral: boolean };

export function traverse(
  filters: Filter[],
  state: TraverseState = { depth: 0, behavioral: false },
): [LeafFilter, TraverseState][] {
  return filters.flatMap((filter) => traverseTree(filter, state));
}

function traverseTree(
  filter: Filter,
  state: TraverseState,
): [LeafFilter, TraverseState][] {
  switch (filter.kind) {
    case "leaf":
      return [[filter, state]];
    case "and":
    case "or":
      return traverse(filter.filters, { ...state, depth: state.depth + 1 });
    default:
      return traverseTree(filter.filter, {
        depth: state.depth + 1,
        behavioral:
          state.behavioral ||
          filter.kind === "has_done" ||
          filter.kind === "has_not_done",
      });
  }
}

export type DimensionOptions = {
  minDepth?: number;
  maxDepth?: number;
  behavioral?: "ignore" | "only";
};

export function dimensionsUsedInFilters(
  filters: Filter[],
  options: DimensionOptions = {},
) {
  const { minDepth = 0, maxDepth = 999, behavioral } = options;
  return traverse(filters)
    .filter(([, state]) => {
      if (behavioral === "ignore" && state.behavioral) return false;
      if (behavioral === "only" && !state.behavioral) return false;
      return state.depth >= minDepth && state.depth <= maxDepth;
    })
    .map(([filter]) => filter.dimension);
}

export const filteringOnDimension = (
  filters: Filter[],
  dimension: string,
  options: DimensionOptions = {},
) => dimensionsUsedInFilters(filters, options).includes(dimension);

export const allLeafFilters = (filters: Filter[]) =>
  traverse(filters).map(([filter]) => filter);

export function toplevelFilter(filters: Filter[], prefix: string) {
  return filters.find(
    (filter): filter is LeafFilter =>
      filter.kind === "leaf" && filter.dimension.startsWith(prefix),
  );
}

export function removeToplevelFilters(filters: Filter[], prefixes: string[]) {
  return filters.filter(
    (filter) =>
      filter.kind !== "leaf" ||
      !prefixes.some((prefix) => filter.dimension.startsWith(prefix)),
  );
}

export function transformFilters(
  filters: Filter[],
  transformer: (filter: Filter) => Filter[] | null,
): Filter[] {
  return filters.flatMap((filter) => transformTree(filter, transformer));
}

function transformTree(
  filter: Filter,
  transformer: (filter: Filter) => Filter[] | null,
): Filter[] {
  const transformed = transformer(filter);
  if (transformed) return transformed;
  switch (filter.kind) {
    case "leaf":
      return [filter];
    case "and":
    case "or":
      return [
        {
          kind: filter.kind,
          filters: transformFilters(filter.filters, transformer),
        },
      ];
    default: {
      const [child] = transformTree(filter.filter, transformer);
      return child ? [{ kind: filter.kind, filter: child }] : [];
    }
  }
}

export function renameDimensions(
  filters: Filter[],
  renames: Record<string, string>,
) {
  return transformFilters(filters, (filter) =>
    filter.kind === "leaf"
      ? [
          {
            ...filter,
            dimension: renames[filter.dimension] ?? filter.dimension,
          },
        ]
      : null,
  );
}

export const removeIgnoredInTotals = (filters: Filter[]) =>
  transformFilters(filters, (filter) =>
    filter.kind === "ignore_in_totals" ? [] : null,
  );

export function toApiFilter(filter: Filter): unknown[] {
  switch (filter.kind) {
    case "leaf": {
      const base: unknown[] = [filter.op, filter.dimension, filter.clauses];
      return filter.modifiers ? [...base, filter.modifiers] : base;
    }
    case "and":
    case "or":
      return [filter.kind, filter.filters.map(toApiFilter)];
    case "ignore_in_totals":
      return ["ignore_in_totals_query", toApiFilter(filter.filter)];
    default:
      return [filter.kind, toApiFilter(filter.filter)];
  }
}

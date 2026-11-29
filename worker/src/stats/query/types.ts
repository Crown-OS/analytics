export const METRICS = [
  "visitors",
  "visits",
  "pageviews",
  "exit_rate",
  "views_per_visit",
  "bounce_rate",
  "visit_duration",
  "events",
  "conversion_rate",
  "total_visitors",
  "group_conversion_rate",
  "time_on_page",
  "percentage",
  "scroll_depth",
] as const;

export type Metric = (typeof METRICS)[number];

export type LeafOperator =
  | "is"
  | "is_not"
  | "matches"
  | "matches_not"
  | "matches_wildcard"
  | "matches_wildcard_not"
  | "contains"
  | "contains_not";

export type Clause = string | number;

export type Modifiers = { case_sensitive?: boolean };

export type LeafFilter = {
  kind: "leaf";
  op: LeafOperator;
  dimension: string;
  clauses: Clause[];
  modifiers?: Modifiers;
  resolved?: string[];
};

export type WrapperKind =
  | "not"
  | "has_done"
  | "has_not_done"
  | "ignore_in_totals";

export type Filter =
  | LeafFilter
  | { kind: WrapperKind; filter: Filter }
  | { kind: "and" | "or"; filters: Filter[] };

export type Day = string;

export type InputDateRange =
  | {
      kind:
        | "realtime"
        | "realtime_30m"
        | "day"
        | "24h"
        | "month"
        | "year"
        | "all";
    }
  | { kind: "last_n_days" | "last_n_months"; n: number }
  | { kind: "date_range"; from: Day; to: Day }
  | { kind: "datetime_range"; from: number; to: number };

export type Compare =
  | null
  | "previous_period"
  | "year_over_year"
  | { kind: "date_range"; from: Day; to: Day };

export type Include = {
  imports: boolean;
  imports_meta: boolean;
  time_labels: boolean;
  time_label_result_indices: boolean;
  empty_metrics: boolean;
  present_index: boolean;
  partial_time_labels: boolean;
  total_rows: boolean;
  compare: Compare;
  compare_match_day_of_week: boolean;
};

export type Direction = "asc" | "desc";

export type OrderBy = [string, Direction][];

export type Pagination = { limit: number; offset: number };

export type TimeRange = { first: number; last: number };

export type Goal = {
  id: number;
  displayName: string;
  eventName: string | null;
  pagePath: string | null;
  scrollThreshold: number;
  customProps: Record<string, string>;
};

export type GoalType = "event" | "page" | "scroll";

export type PreloadedGoals = { all: Goal[]; matching: Goal[] };

export type ParsedParams = {
  inputDateRange: InputDateRange;
  relativeDate: Day | null;
  metrics: Metric[];
  dimensions: string[];
  filters: Filter[];
  orderBy: OrderBy | null;
  pagination: Pagination;
  include: Include;
};

export type Query = {
  inputDateRange: InputDateRange;
  range: TimeRange;
  comparisonRange: TimeRange | null;
  metrics: Metric[];
  dimensions: string[];
  filters: Filter[];
  orderBy: OrderBy | null;
  pagination: Pagination | null;
  include: Include;
  now: number;
  goals: PreloadedGoals;
  statsStart: Day | null;
  smearSessionMetrics: boolean;
  joinType: "left" | "full";
  rollupThrough?: Day | null;
  imports: ImportState;
};

export type ImportSkipReason =
  | "no_imported_data"
  | "out_of_range"
  | "unsupported_interval"
  | "unsupported_query";

export type ImportState = {
  available: { first: Day; last: Day } | null;
  included: boolean;
  skipReason: ImportSkipReason | null;
};

export class QueryError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

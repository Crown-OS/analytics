import { filteringOnDimension } from "./query/filters";
import type {
  Filter,
  Goal,
  GoalType,
  LeafFilter,
  PreloadedGoals,
} from "./query/types";

type GoalRow = {
  id: number;
  event_name: string | null;
  page_path: string | null;
  scroll_threshold: number;
  display_name: string;
  custom_props: string | null;
};

const toGoal = (row: GoalRow): Goal => ({
  id: row.id,
  displayName: row.display_name,
  eventName: row.event_name,
  pagePath: row.page_path,
  scrollThreshold: row.scroll_threshold,
  customProps: row.custom_props
    ? (JSON.parse(row.custom_props) as Record<string, string>)
    : {},
});

export async function loadGoals(db: D1Database): Promise<Goal[]> {
  const { results } = await db
    .prepare(
      "SELECT id, event_name, page_path, scroll_threshold, display_name, custom_props FROM goals ORDER BY id",
    )
    .all<GoalRow>();
  return results.map(toGoal);
}

export function goalType(goal: Goal): GoalType {
  if (goal.eventName !== null) return "event";
  return goal.scrollThreshold > -1 ? "scroll" : "page";
}

export const hasCustomProps = (goal: Goal) =>
  Object.keys(goal.customProps).length > 0;

export function expectedEventName(goal: Goal) {
  const type = goalType(goal);
  if (type === "event") return goal.eventName as string;
  return type === "page" ? "pageview" : "engagement";
}

const normalize = (value: string, filter: LeafFilter) =>
  filter.modifiers?.case_sensitive === false ? value.toLowerCase() : value;

export function goalMatchesClause(
  goal: Goal,
  filter: LeafFilter,
  clause: string,
) {
  const name = normalize(goal.displayName, filter);
  const expected = normalize(clause, filter);
  return filter.op === "contains" ? name.includes(expected) : name === expected;
}

function matchingToplevel(goals: Goal[], filters: Filter[]) {
  return filters.reduce((matching, filter) => {
    if (filter.kind !== "leaf" || filter.dimension !== "event:goal")
      return matching;
    return matching.filter((goal) =>
      filter.clauses.some((clause) =>
        goalMatchesClause(goal, filter, String(clause)),
      ),
    );
  }, goals);
}

export function preloadGoals(
  goals: Goal[],
  dimensions: string[],
  filters: Filter[],
): PreloadedGoals {
  if (
    !dimensions.includes("event:goal") &&
    !filteringOnDimension(filters, "event:goal")
  )
    return { all: [], matching: [] };
  return { all: goals, matching: matchingToplevel(goals, filters) };
}

export const toplevelScrollGoalFilters = (
  filters: Filter[],
  goals: PreloadedGoals,
) =>
  filters.some((f) => f.kind === "leaf" && f.dimension === "event:goal") &&
  goals.matching.some((goal) => goalType(goal) === "scroll");

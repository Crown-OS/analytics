import { goalMatchesClause, goalType, hasCustomProps } from "../goals";
import { filteringOnDimension } from "../query/filters";
import type { Goal, LeafFilter, Query } from "../query/types";
import { propValue } from "./columns";
import { lit, litList } from "./literal";
import { pageGlobs, usesPageRegex } from "./patterns";

const or = (conditions: string[]) =>
  conditions.length ? `(${conditions.join(" OR ")})` : "0";
const and = (conditions: string[]) =>
  conditions.length ? `(${conditions.join(" AND ")})` : "1";

function pathCondition(pagePath: string) {
  if (!usesPageRegex(pagePath)) return `e.pathname = ${lit(pagePath)}`;
  return or(pageGlobs(pagePath).map((glob) => `e.pathname GLOB ${lit(glob)}`));
}

const propsConditions = (goal: Goal) =>
  Object.entries(goal.customProps).map(
    ([key, value]) => `${propValue("e", key)} = ${lit(value)}`,
  );

export function goalCondition(goal: Goal) {
  const props = hasCustomProps(goal) ? propsConditions(goal) : [];
  switch (goalType(goal)) {
    case "event":
      return and([`e.name = ${lit(goal.eventName as string)}`, ...props]);
    case "page":
      return and([
        "e.name = 'pageview'",
        pathCondition(goal.pagePath as string),
        ...props,
      ]);
    case "scroll":
      return and([
        pathCondition(goal.pagePath as string),
        "e.sd IS NOT NULL",
        "e.sd <= 100",
        `e.sd >= ${lit(goal.scrollThreshold)}`,
        ...props,
      ]);
  }
}

export function goalFilterCondition(query: Query, filter: LeafFilter) {
  if (filter.op !== "is" && filter.op !== "contains") return "0";
  return or(
    filter.clauses.flatMap((clause) =>
      query.goals.all
        .filter((goal) => goalMatchesClause(goal, filter, String(clause)))
        .map(goalCondition),
    ),
  );
}

export function goalJoin(query: Query) {
  const goals = query.goals.matching;
  if (goals.length === 0) return "JOIN (SELECT 0 AS gi WHERE 0) g ON 0";
  const indices = lit(JSON.stringify(goals.map((_, i) => i + 1)));
  const conditions = goals.map(
    (goal, i) => `(g.gi = ${i + 1} AND ${goalCondition(goal)})`,
  );
  return `JOIN (SELECT value AS gi FROM json_each(${indices})) g ON ${conditions.join(" OR ")}`;
}

const expectedNames = (goal: Goal) => {
  switch (goalType(goal)) {
    case "event":
      return [goal.eventName as string];
    case "page":
      return ["pageview"];
    case "scroll":
      return ["pageview", "engagement"];
  }
};

export function derivedNameFilter(query: Query) {
  if (filteringOnDimension(query.filters, "event:goal")) return null;
  if (query.goals.matching.length > 0)
    return `e.name IN ${litList([...new Set(query.goals.matching.flatMap(expectedNames))])}`;
  if (
    !query.metrics.includes("time_on_page") &&
    !query.metrics.includes("scroll_depth")
  )
    return "e.name != 'engagement'";
  return null;
}

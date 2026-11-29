import { lit } from "../sql/literal";

export type RollupTable = "sessions" | "events";

export type Dimset = {
  name: string;
  table: RollupTable;
  dimensions: string[];
  columns: string[];
};

const session = (
  name: string,
  dimensions: string[],
  columns: string[],
): Dimset => ({
  name: `s:${name}`,
  table: "sessions",
  dimensions,
  columns,
});

const simpleSession = (key: string) =>
  session(`visit:${key}`, [`visit:${key}`], [`s.${key}`]);

export const SESSION_DIMSETS: Dimset[] = [
  session("", [], []),
  ...[
    "source",
    "referrer",
    "channel",
    "utm_medium",
    "utm_source",
    "utm_campaign",
    "utm_content",
    "utm_term",
    "device",
    "browser",
    "os",
    "entry_page",
    "exit_page",
  ].map(simpleSession),
  session(
    "visit:browser_version",
    ["visit:browser_version", "visit:browser"],
    ["s.browser_version", "s.browser"],
  ),
  session(
    "visit:os_version",
    ["visit:os_version", "visit:os"],
    ["s.os_version", "s.os"],
  ),
  session(
    "visit:country",
    ["visit:country", "visit:country_name"],
    ["s.country", "s.country_name"],
  ),
  session(
    "visit:region",
    ["visit:region", "visit:region_name", "visit:country"],
    ["s.region", "s.region_name", "s.country"],
  ),
  session(
    "visit:city",
    ["visit:city", "visit:city_name", "visit:country"],
    ["s.city", "s.city_name", "s.country"],
  ),
];

export const EVENT_TOTAL: Dimset = {
  name: "e:",
  table: "events",
  dimensions: [],
  columns: [],
};
export const EVENT_PAGE: Dimset = {
  name: "e:event:page",
  table: "events",
  dimensions: ["event:page"],
  columns: ["e.pathname"],
};
export const EVENT_NAME: Dimset = {
  name: "e:event:name",
  table: "events",
  dimensions: ["event:name"],
  columns: ["e.name"],
};

export const propDimset = (key: string): Dimset => ({
  name: `e:event:props:${key}`,
  table: "events",
  dimensions: [`event:props:${key}`],
  columns: [],
});

const dayRange = (column: string, from: number, to: number) =>
  `${column} >= ${from} AND ${column} <= ${to}`;

const values = (columns: string[]) =>
  [0, 1, 2]
    .map((i) => `${columns[i] ? `CAST(${columns[i]} AS TEXT)` : "''"} AS v${i}`)
    .join(", ");

const SESSION_METRICS =
  "count(DISTINCT s.user_id) AS visitors, count(*) AS visits, coalesce(sum(s.pageviews), 0) AS pageviews, coalesce(sum(s.events), 0) AS events, coalesce(sum(s.is_bounce), 0) AS bounces, coalesce(sum(s.duration), 0) AS duration, 0 AS top_ms, 0 AS top_visits, 0 AS sd_sum, 0 AS sd_visits";

const EVENT_COUNTS =
  "count(DISTINCT CASE WHEN e.name != 'engagement' THEN e.user_id END) AS visitors, count(DISTINCT CASE WHEN e.name != 'engagement' THEN e.session_id END) AS visits, count(CASE WHEN e.name = 'pageview' THEN 1 END) AS pageviews, count(CASE WHEN e.name != 'engagement' THEN 1 END) AS events, 0 AS bounces, 0 AS duration";

const TIME_ON_PAGE =
  "coalesce(sum(e.et), 0) AS top_ms, count(DISTINCT CASE WHEN e.sd IS NOT NULL THEN e.session_id END) AS top_visits";

export const ROLLUP_COLUMNS =
  "dimset, day, v0, v1, v2, visitors, visits, pageviews, events, bounces, duration, top_ms, top_visits, sd_sum, sd_visits";

function sessionSelect(dimset: Dimset, from: number, to: number) {
  return `SELECT ${lit(dimset.name)} AS dimset, date(s.start, 'unixepoch') AS day, ${values(dimset.columns)}, ${SESSION_METRICS} FROM sessions s WHERE ${dayRange("s.start", from, to)} GROUP BY day, v0, v1, v2`;
}

function eventSelect(dimset: Dimset, from: number, to: number) {
  const engagementExcluded =
    dimset === EVENT_NAME ? " AND e.name != 'engagement'" : "";
  return `SELECT ${lit(dimset.name)} AS dimset, date(e.ts, 'unixepoch') AS day, ${values(dimset.columns)}, ${EVENT_COUNTS}, ${TIME_ON_PAGE}, 0 AS sd_sum, 0 AS sd_visits FROM events e WHERE ${dayRange("e.ts", from, to)}${engagementExcluded} GROUP BY day, v0, v1, v2`;
}

function pageSelect(from: number, to: number) {
  const counts = `SELECT date(e.ts, 'unixepoch') AS day, e.pathname AS v0, ${EVENT_COUNTS}, ${TIME_ON_PAGE} FROM events e WHERE ${dayRange("e.ts", from, to)} GROUP BY day, v0`;
  const perSession = `SELECT date(e.ts, 'unixepoch') AS day, e.pathname AS v0, max(e.sd) AS depth FROM events e WHERE ${dayRange("e.ts", from, to)} AND e.sd IS NOT NULL AND e.sd <= 100 GROUP BY day, v0, e.session_id`;
  const scroll = `SELECT day, v0, sum(depth) AS sd_sum, count(*) AS sd_visits FROM (${perSession}) GROUP BY day, v0`;
  return `SELECT ${lit(EVENT_PAGE.name)} AS dimset, c.day AS day, c.v0 AS v0, '' AS v1, '' AS v2, c.visitors, c.visits, c.pageviews, c.events, c.bounces, c.duration, c.top_ms, c.top_visits, coalesce(sc.sd_sum, 0) AS sd_sum, coalesce(sc.sd_visits, 0) AS sd_visits FROM (${counts}) c LEFT JOIN (${scroll}) sc ON sc.day = c.day AND sc.v0 = c.v0`;
}

function propsSelect(from: number, to: number, key: string | null) {
  const keys =
    key === null
      ? `SELECT name AS key FROM allowed_props UNION SELECT j.key FROM events e2, json_each(e2.props) j WHERE ${dayRange("e2.ts", from, to)}`
      : `SELECT ${lit(key)} AS key`;
  const value = `coalesce(nullif(json_extract(e.props, '$."' || k.key || '"'), ''), '(none)')`;
  return `WITH k AS MATERIALIZED (${keys}) SELECT 'e:event:props:' || k.key AS dimset, date(e.ts, 'unixepoch') AS day, CAST(${value} AS TEXT) AS v0, '' AS v1, '' AS v2, ${EVENT_COUNTS}, 0 AS top_ms, 0 AS top_visits, 0 AS sd_sum, 0 AS sd_visits FROM events e JOIN k WHERE ${dayRange("e.ts", from, to)} AND e.name != 'engagement' GROUP BY dimset, day, v0`;
}

export function dimsetSelect(dimset: Dimset, from: number, to: number) {
  if (dimset.table === "sessions") return sessionSelect(dimset, from, to);
  if (dimset === EVENT_PAGE || dimset.name === EVENT_PAGE.name)
    return pageSelect(from, to);
  if (dimset.name.startsWith("e:event:props:"))
    return propsSelect(from, to, dimset.name.slice(14));
  return eventSelect(dimset, from, to);
}

function combinedSelect(
  dimsets: Dimset[],
  table: RollupTable,
  from: number,
  to: number,
) {
  const names = lit(JSON.stringify(dimsets.map((d) => d.name)));
  const value = (i: number) => {
    const cases = dimsets
      .filter((d) => d.columns[i])
      .map((d) => `WHEN ${lit(d.name)} THEN CAST(${d.columns[i]} AS TEXT)`);
    return `${cases.length ? `CASE d.value ${cases.join(" ")} ELSE '' END` : "''"} AS v${i}`;
  };
  const source =
    table === "sessions"
      ? `${SESSION_METRICS} FROM sessions s CROSS JOIN json_each(${names}) d WHERE ${dayRange("s.start", from, to)}`
      : `${EVENT_COUNTS}, ${TIME_ON_PAGE}, 0 AS sd_sum, 0 AS sd_visits FROM events e CROSS JOIN json_each(${names}) d WHERE ${dayRange("e.ts", from, to)} AND (d.value = ${lit(EVENT_TOTAL.name)} OR e.name != 'engagement')`;
  const day =
    table === "sessions"
      ? "date(s.start, 'unixepoch')"
      : "date(e.ts, 'unixepoch')";
  return `SELECT d.value AS dimset, ${day} AS day, ${[0, 1, 2].map(value).join(", ")}, ${source} GROUP BY d.value, day, v0, v1, v2`;
}

export const materializationSelects = (from: number, to: number) => [
  combinedSelect(SESSION_DIMSETS, "sessions", from, to),
  combinedSelect([EVENT_TOTAL, EVENT_NAME], "events", from, to),
  pageSelect(from, to),
  propsSelect(from, to, null),
];

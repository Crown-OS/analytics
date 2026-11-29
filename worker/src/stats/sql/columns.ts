import type { Query } from "../query/types";
import { dateRangeOf } from "../time/labels";
import { jsonPath, lit } from "./literal";

export type Table = "events" | "sessions";

export const alias = (table: Table) => (table === "events" ? "e" : "s");

const SESSION_COLUMNS: Record<string, string> = {
  entry_page: "entry_page",
  exit_page: "exit_page",
  entry_page_hostname: "entry_page_hostname",
  exit_page_hostname: "exit_page_hostname",
};

const VISIT_COLUMNS: Record<string, string> = {
  source: "source",
  channel: "channel",
  referrer: "referrer",
  utm_medium: "utm_medium",
  utm_source: "utm_source",
  utm_campaign: "utm_campaign",
  utm_content: "utm_content",
  utm_term: "utm_term",
  screen: "device",
  device: "device",
  browser: "browser",
  browser_version: "browser_version",
  os: "os",
  os_version: "os_version",
  country: "country",
  region: "region",
  city: "city",
  country_name: "country_name",
  region_name: "region_name",
  city_name: "city_name",
  ...SESSION_COLUMNS,
};

export const isSessionOnlyVisitKey = (key: string) => key in SESSION_COLUMNS;

export function filterColumn(dimension: string): string | null {
  if (dimension === "event:page") return "pathname";
  if (dimension === "event:hostname") return "hostname";
  if (dimension === "event:name") return "name";
  if (dimension.startsWith("visit:"))
    return VISIT_COLUMNS[dimension.slice(6)] ?? null;
  return null;
}

const NO_REF = "Direct / None";
const NOT_SET = "(not set)";

const BLANK_LABELS: Record<string, string> = {
  utm_medium: NOT_SET,
  utm_source: NOT_SET,
  utm_campaign: NOT_SET,
  utm_content: NOT_SET,
  utm_term: NOT_SET,
  source: NO_REF,
  referrer: NO_REF,
  channel: "Direct",
  device: NOT_SET,
  os: NOT_SET,
  os_version: NOT_SET,
  browser: NOT_SET,
  browser_version: NOT_SET,
};

export const NO_REF_COLUMNS = new Set([
  "source",
  "referrer",
  "utm_medium",
  "utm_source",
  "utm_campaign",
  "utm_content",
  "utm_term",
]);

export function dbValue(column: string, value: string | number) {
  if (typeof value === "number") return value;
  if (value === NO_REF && NO_REF_COLUMNS.has(column)) return "";
  if (value === NOT_SET) return "";
  if (column === "country" && value === "\u0000\u0000") return "";
  return value;
}

export const propValue = (t: string, key: string, column = "props") =>
  `json_extract(${t}.${column}, ${jsonPath(key)})`;
export const propExists = (t: string, key: string, column = "props") =>
  `json_type(${t}.${column}, ${jsonPath(key)}) IS NOT NULL`;

export const labeledColumn = (expr: string, column: string) =>
  withBlankLabel(expr, BLANK_LABELS[column]);

const withBlankLabel = (expr: string, label: string | undefined) =>
  label ? `CASE WHEN ${expr} = '' THEN ${lit(label)} ELSE ${expr} END` : expr;

export function timeExpression(
  dimension: string,
  timestamp: string,
  query: Query,
) {
  switch (dimension) {
    case "time:month":
      return `strftime('%Y-%m-01', ${timestamp}, 'unixepoch')`;
    case "time:week":
      return `max(date(${timestamp}, 'unixepoch', 'weekday 0', '-6 days'), ${lit(dateRangeOf(query.range)[0])})`;
    case "time:day":
      return `date(${timestamp}, 'unixepoch')`;
    case "time:hour":
      return `strftime('%Y-%m-%d %H:00:00', ${timestamp}, 'unixepoch')`;
    default:
      return `strftime('%Y-%m-%d %H:%M:00', ${timestamp}, 'unixepoch')`;
  }
}

export function dimensionExpression(
  dimension: string,
  table: Table,
  query: Query,
): string {
  const t = alias(table);
  if (dimension.startsWith("time:"))
    return timeExpression(
      dimension,
      table === "sessions" ? `min(s.ts, ${lit(query.range.last)})` : "e.ts",
      query,
    );
  if (dimension === "event:goal") return "g.gi";
  if (dimension === "event:prop_key") return "pk.key";
  if (dimension.startsWith("event:props:"))
    return `coalesce(nullif(${propValue(t, dimension.slice(12))}, ''), '(none)')`;
  const column = filterColumn(dimension);
  if (!column) throw new Error(`unsupported dimension ${dimension}`);
  const owner =
    dimension.startsWith("visit:") && isSessionOnlyVisitKey(dimension.slice(6))
      ? "s"
      : t;
  return withBlankLabel(`${owner}.${column}`, BLANK_LABELS[column]);
}

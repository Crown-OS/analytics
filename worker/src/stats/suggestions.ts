import { removeToplevelFilters } from "./query/filters";
import type { Query } from "./query/types";
import { propExists, propValue } from "./sql/columns";
import { lit } from "./sql/literal";
import { baseEventsFrom } from "./sql/table-sql";
import { whereClause } from "./sql/where";

export type Suggestion = { value: string | number; label: string };

const NO_REF = "Direct / None";
const LIMIT = 25;

const COLUMNS: Record<string, { column: string; events: boolean }> = {
  page: { column: "pathname", events: true },
  hostname: { column: "hostname", events: true },
  entry_page: { column: "entry_page", events: false },
  exit_page: { column: "exit_page", events: false },
  source: { column: "source", events: false },
  channel: { column: "channel", events: false },
  referrer: { column: "referrer", events: false },
  utm_source: { column: "utm_source", events: false },
  utm_medium: { column: "utm_medium", events: false },
  utm_campaign: { column: "utm_campaign", events: false },
  utm_content: { column: "utm_content", events: false },
  utm_term: { column: "utm_term", events: false },
  browser: { column: "browser", events: false },
  browser_version: { column: "browser_version", events: false },
  os: { column: "os", events: false },
  os_version: { column: "os_version", events: false },
  operating_system: { column: "os", events: false },
  operating_system_version: { column: "os_version", events: false },
  screen: { column: "device", events: false },
  screen_size: { column: "device", events: false },
};

type Row = Record<string, string | number | null>;

const wrap = (values: (string | number)[]): Suggestion[] =>
  [...new Set(values)].map((value) => ({ value, label: String(value) }));

const like = (search: string) => lit(`%${search}%`);

const sessionsFrom = (query: Query) =>
  `FROM sessions s WHERE ${whereClause("sessions", query)}`;

async function all(db: D1Database, sql: string) {
  return (await db.prepare(sql).all<Row>()).results;
}

const includesFolded = (haystack: string, needle: string) =>
  haystack.toLowerCase().includes(needle.toLowerCase());

async function locationSuggestions(
  db: D1Database,
  query: Query,
  kind: string,
  search: string,
) {
  const from = sessionsFrom(query);
  if (kind === "country") {
    const rows = await all(
      db,
      `SELECT country AS value, max(country_name) AS label ${from} AND country != '' GROUP BY country ORDER BY count(*) DESC`,
    );
    return rows
      .filter(
        (r) =>
          !search ||
          includesFolded(String(r.label), search) ||
          String(r.value).toLowerCase() === search.toLowerCase(),
      )
      .slice(0, LIMIT)
      .map((r) => ({
        value: String(r.value),
        label: String(r.label || r.value),
      }));
  }
  const column = kind === "region" ? "region" : "city";
  const nameColumn = kind === "region" ? "region_name" : "city_name";
  const empty = kind === "region" ? "''" : "0";
  const rows = await all(
    db,
    `SELECT ${column} AS value, max(${nameColumn}) AS label ${from} AND ${column} != ${empty} GROUP BY ${column} ORDER BY count(*) DESC LIMIT ${search ? 5000 : 24}`,
  );
  return rows
    .filter(
      (r) =>
        !search ||
        includesFolded(String(r.label ?? ""), search) ||
        (kind === "region" && includesFolded(String(r.value), search)),
    )
    .slice(0, LIMIT)
    .map((r) => ({
      value: r.value as string | number,
      label: String(r.label || (kind === "city" ? "N/A" : r.value)),
    }));
}

async function propKeySuggestions(
  db: D1Database,
  query: Query,
  search: string,
  allowed: string[],
) {
  const allowedFilter = allowed.length
    ? ` AND pk.key IN (${allowed.map(lit).join(", ")})`
    : "";
  const rows = await all(
    db,
    `SELECT pk.key AS value ${baseEventsFrom(query, ["JOIN json_each(e.props) pk"])} AND pk.key LIKE ${like(search)}${allowedFilter} GROUP BY pk.key ORDER BY count(*) DESC LIMIT ${LIMIT}`,
  );
  return wrap(rows.map((r) => String(r.value)));
}

async function columnSuggestions(
  db: D1Database,
  query: Query,
  filterName: string,
  search: string,
) {
  const spec = COLUMNS[filterName];
  if (!spec) return [];
  const term = ["page", "entry_page", "exit_page"].includes(filterName)
    ? search.replace(/\*/g, "")
    : search;
  const alias = spec.events ? "e" : "s";
  const from = spec.events ? baseEventsFrom(query) : sessionsFrom(query);
  const rows = await all(
    db,
    `SELECT ${alias}.${spec.column} AS value ${from} AND ${alias}.${spec.column} LIKE ${like(term)} GROUP BY ${alias}.${spec.column} ORDER BY count(*) DESC LIMIT ${LIMIT}`,
  );
  const values = rows.map((r) => String(r.value ?? ""));
  if (
    filterName === "source" &&
    NO_REF.toLowerCase().includes(search.toLowerCase())
  )
    values.unshift(NO_REF);
  return wrap(values.filter((v) => v !== ""));
}

export type SuggestionContext = { goals: string[]; allowedProps: string[] };

export async function filterSuggestions(
  db: D1Database,
  query: Query,
  filterName: string,
  search: string,
  context: SuggestionContext,
): Promise<Suggestion[]> {
  if (
    filterName === "country" ||
    filterName === "region" ||
    filterName === "city"
  )
    return locationSuggestions(db, query, filterName, search);
  if (filterName === "goal")
    return wrap(context.goals.filter((goal) => includesFolded(goal, search)));
  if (filterName === "prop_key")
    return propKeySuggestions(db, query, search, context.allowedProps);
  return columnSuggestions(db, query, filterName, search);
}

export async function propValueSuggestions(
  db: D1Database,
  query: Query,
  key: string,
  search: string,
) {
  const withoutProp = {
    ...query,
    filters: removeToplevelFilters(query.filters, [`event:props:${key}`]),
  };
  const [none, values] = await db.batch<Row>([
    db.prepare(
      `SELECT '(none)' AS value ${baseEventsFrom(withoutProp)} AND NOT (${propExists("e", key)}) LIMIT 1`,
    ),
    db.prepare(
      `SELECT ${propValue("e", key)} AS value ${baseEventsFrom(query)} AND ${propExists("e", key)} AND ${propValue("e", key)} LIKE ${like(search)} GROUP BY 1 ORDER BY count(*) DESC LIMIT ${LIMIT}`,
    ),
  ]);
  return wrap(
    [...(none?.results ?? []), ...(values?.results ?? [])].map((r) =>
      String(r.value),
    ),
  );
}

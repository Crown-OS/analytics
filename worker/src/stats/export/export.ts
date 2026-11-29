import { buildQuery, type SiteData } from "../query/builder";
import { toplevelFilter } from "../query/filters";
import { defaultValue } from "../query/metrics";
import { parseDashboardQuery } from "../query/parse";
import {
  buildRows,
  d1Executor,
  prepareQuery,
  type ResultRow,
  rollupThrough,
} from "../query/runner";
import type { Day, Query } from "../query/types";
import { buildSql } from "../sql/query-builder";
import { timeLabels } from "../time/labels";
import { toCsv } from "./csv";

const CSV_FILENAMES = [
  "visitors.csv",
  "pages.csv",
  "entry_pages.csv",
  "exit_pages.csv",
  "browsers.csv",
  "browser_versions.csv",
  "operating_systems.csv",
  "operating_system_versions.csv",
  "devices.csv",
  "channels.csv",
  "sources.csv",
  "referrers.csv",
  "utm_mediums.csv",
  "utm_sources.csv",
  "utm_campaigns.csv",
  "utm_contents.csv",
  "utm_terms.csv",
  "countries.csv",
  "regions.csv",
  "cities.csv",
  "custom_props.csv",
  "conversions.csv",
];

const MAX_CUSTOM_PROP_KEYS = 10;

type Body = Record<string, unknown>;
type ReportParams = {
  dimensions?: unknown;
  metrics?: unknown;
  always_on_filters?: unknown;
};

type Report = { filename: string; query: Query };

function rawParams(body: Body, report: ReportParams) {
  const filters = Array.isArray(body.filters) ? body.filters : [];
  return {
    dimensions: report.dimensions,
    metrics: report.metrics,
    date_range: body.date_range,
    relative_date: body.relative_date,
    filters: Array.isArray(report.always_on_filters)
      ? [...filters, ...report.always_on_filters]
      : filters,
    include: body.include,
  };
}

async function reportQuery(
  raw: Record<string, unknown>,
  site: SiteData,
  now: number,
) {
  return buildQuery(parseDashboardQuery(raw), site, now);
}

function orderFor(query: Query): Query {
  if (query.dimensions.join() === "event:goal")
    return { ...query, orderBy: [["visitors", "desc"]] };
  return {
    ...query,
    orderBy: [
      ["visitors", "desc"],
      ...query.dimensions.map((d): [string, "asc"] => [d, "asc"]),
    ],
  };
}

function finalizeQuery(filename: string, query: Query): Query {
  if (filename === "visitors.csv") {
    const time = query.dimensions[0] as string;
    return {
      ...query,
      orderBy: [[time, "asc"]],
      include: { ...query.include, time_labels: true, empty_metrics: true },
    };
  }
  const limit =
    filename === "pages.csv" || filename === "exit_pages.csv" ? 100 : 300;
  return { ...orderFor(query), pagination: { limit, offset: 0 } };
}

function metricLabels(query: Query): string[] {
  const goalFilter = query.filters.some(
    (f) => f.kind === "leaf" && f.dimension === "event:goal",
  );
  const dims = query.dimensions.join(",");
  let overrides: Record<string, string> = {};
  if (goalFilter) {
    if (dims.startsWith("time:"))
      overrides = {
        visitors: "unique_conversions",
        events: "total_conversions",
        group_conversion_rate: "conversion_rate",
      };
    else if (dims === "event:goal")
      overrides = {
        visitors: "unique_conversions",
        events: "total_conversions",
      };
    else
      overrides = {
        visitors: "conversions",
        group_conversion_rate: "conversion_rate",
      };
  } else if (dims === "visit:entry_page")
    overrides = { visitors: "unique_entrances", visits: "total_entrances" };
  else if (dims === "visit:exit_page")
    overrides = { visitors: "unique_exits", visits: "total_exits" };
  else if (dims === "event:goal")
    overrides = { visitors: "unique_conversions", events: "total_conversions" };
  return query.metrics.map((m) => overrides[m] ?? m);
}

const VERSION_REPORTS = new Set([
  "visit:browser_version,visit:browser",
  "visit:os_version,visit:os",
]);

function dimensionLabels(query: Query) {
  if (query.dimensions[0]?.startsWith("time:")) return ["date"];
  return VERSION_REPORTS.has(query.dimensions.join(","))
    ? ["name", "version"]
    : ["name"];
}

function reportCsv(query: Query, rows: ResultRow[]) {
  const header = [...dimensionLabels(query), ...metricLabels(query)];
  if (query.dimensions[0]?.startsWith("time:")) {
    const byLabel = new Map(
      rows.map((row) => [String(row.dimensions[0]), row.metrics]),
    );
    const empty = query.metrics.map(defaultValue);
    return toCsv([
      header,
      ...timeLabels(query).map((label) => [
        label,
        ...(byLabel.get(label) ?? empty),
      ]),
    ]);
  }
  const reversed = VERSION_REPORTS.has(query.dimensions.join(","));
  return toCsv([
    header,
    ...rows.map((row) => [
      ...(reversed ? [...row.dimensions].reverse() : row.dimensions),
      ...row.metrics,
    ]),
  ]);
}

async function customPropsCsv(
  db: D1Database,
  body: Body,
  report: ReportParams,
  site: SiteData,
  now: number,
  through: Day | null | undefined,
) {
  const base = rawParams(body, report);
  const keysQuery = await reportQuery(
    { ...base, dimensions: ["event:prop_key"], metrics: ["visitors"] },
    site,
    now,
  );
  const toplevel = toplevelFilter(keysQuery.filters, "event:props:");
  let keys: string[];
  if (toplevel) keys = [toplevel.dimension.slice(12)];
  else {
    const prepared = await prepareQuery(
      db,
      {
        ...keysQuery,
        orderBy: [
          ["visitors", "desc"],
          ["event:prop_key", "asc"],
        ],
        pagination: { limit: 25, offset: 0 },
      },
      through,
    );
    const [rows] = await d1Executor(db)([buildSql(prepared)]);
    keys = buildRows(rows ?? [], prepared).map((row) =>
      String(row.dimensions[0]),
    );
  }
  keys = keys.slice(0, MAX_CUSTOM_PROP_KEYS);
  if (keys.length === 0) return null;

  const queries = await Promise.all(
    keys.map(async (key) => {
      const dimension = `event:props:${key}`;
      const query = await reportQuery(
        { ...base, dimensions: [dimension] },
        site,
        now,
      );
      return prepareQuery(
        db,
        {
          ...query,
          orderBy: [
            ["visitors", "desc"],
            [dimension, "asc"],
          ],
          pagination: { limit: 300, offset: 0 },
        },
        through,
      );
    }),
  );
  const results = await d1Executor(db)(queries.map(buildSql));
  const header = ["property", "value", ...(queries[0]?.metrics ?? [])];
  const rows = queries.flatMap((query, i) =>
    buildRows(results[i] ?? [], query).map((row) => [
      keys[i] as string,
      ...row.dimensions,
      ...row.metrics,
    ]),
  );
  return toCsv([header, ...rows]);
}

export async function exportCsvs(
  db: D1Database,
  body: Body,
  site: SiteData,
  now: number,
) {
  const reports = (
    body.reports && typeof body.reports === "object" ? body.reports : {}
  ) as Record<string, ReportParams>;
  const requested = Object.keys(reports)
    .filter((name) => CSV_FILENAMES.includes(name))
    .sort();

  const through = await rollupThrough(db, now);
  const prepared: Report[] = [];
  for (const filename of requested.filter(
    (name) => name !== "custom_props.csv",
  )) {
    const query = await reportQuery(
      rawParams(body, reports[filename] as ReportParams),
      site,
      now,
    );
    prepared.push({
      filename,
      query: await prepareQuery(db, finalizeQuery(filename, query), through),
    });
  }
  const results = prepared.length
    ? await d1Executor(db)(prepared.map((r) => buildSql(r.query)))
    : [];
  const files = prepared.map((report, i) => ({
    name: report.filename,
    content: reportCsv(report.query, buildRows(results[i] ?? [], report.query)),
  }));
  if (requested.includes("custom_props.csv")) {
    const content = await customPropsCsv(
      db,
      body,
      reports["custom_props.csv"] as ReportParams,
      site,
      now,
      through,
    );
    if (content !== null) files.push({ name: "custom_props.csv", content });
  }
  return files.sort((a, b) => a.name.localeCompare(b.name));
}

import { beforeAll, describe, expect, it } from "vitest";
import { resetSaltCache } from "../src/ingest/visitor";
import { loadGoals } from "../src/stats/goals";
import { buildQuery } from "../src/stats/query/builder";
import { parseDashboardQuery } from "../src/stats/query/parse";
import { toResponse } from "../src/stats/query/result";
import { runQuery } from "../src/stats/query/runner";
import { createD1, type TestD1 } from "./support/d1";
import { SITE, track, UA } from "./support/track";

const at = (iso: string) => Date.parse(iso) / 1000;
const NOW = at("2026-11-29T12:00:00Z");
const RANGE = ["2026-11-20", "2026-11-21"];

let db: TestD1;

async function seed() {
  const a = {
    ip: "198.51.100.1",
    ua: UA.chromeLinux,
    country: "US",
    region: "CA",
    regionName: "California",
    city: "San Jose",
  };
  const b = {
    ip: "198.51.100.2",
    ua: UA.firefoxWindows,
    country: "DE",
    region: "BE",
    regionName: "Berlin",
    city: "Berlin",
  };
  const c = { ip: "198.51.100.3", ua: UA.safariIphone };

  await track(db, {
    ...a,
    at: at("2026-11-20T10:00:00Z"),
    path: "/",
    referrer: "https://www.google.com/",
  });
  await track(db, {
    ...a,
    at: at("2026-11-20T10:00:50Z"),
    name: "engagement",
    path: "/",
    sd: 50,
    e: 20000,
  });
  await track(db, {
    ...a,
    at: at("2026-11-20T10:01:00Z"),
    path: "/download",
    referrer: "https://crownos.org/",
  });
  await track(db, {
    ...a,
    at: at("2026-11-20T10:01:20Z"),
    name: "engagement",
    path: "/download",
    sd: 90,
    e: 10000,
  });
  await track(db, {
    ...a,
    at: at("2026-11-20T10:01:30Z"),
    name: "Download ISO",
    path: "/download",
    props: { placement: "hero", version: "1.0" },
  });

  await track(db, {
    ...b,
    at: at("2026-11-20T11:00:00Z"),
    path: "/",
    referrer: "https://news.ycombinator.com/item?id=1",
  });
  await track(db, {
    ...b,
    at: at("2026-11-20T11:00:10Z"),
    name: "engagement",
    path: "/",
    sd: 30,
    e: 5000,
  });

  await track(db, {
    ...c,
    at: at("2026-11-21T09:00:00Z"),
    path: "/docs",
    query: "?utm_source=newsletter&utm_medium=email",
  });
  await track(db, { ...c, at: at("2026-11-21T09:00:30Z"), path: "/" });

  await track(db, { ...b, at: at("2026-11-21T15:00:00Z"), path: "/download" });
  await track(db, {
    ...b,
    at: at("2026-11-21T15:00:10Z"),
    name: "Outbound Link: Click",
    path: "/download",
    props: { url: "https://github.com/crownos" },
  });

  const dropped = await track(db, {
    ua: UA.bot,
    at: at("2026-11-21T16:00:00Z"),
    path: "/",
  });
  expect(dropped).toEqual({ dropped: "bot" });
}

beforeAll(async () => {
  resetSaltCache();
  db = createD1();
  await seed();
});

async function query(body: Record<string, unknown>, rollups = true) {
  const site = {
    goals: await loadGoals(db),
    statsStart: "2026-11-20",
    loadSegments: async () => new Map(),
  };
  const built = await buildQuery(
    parseDashboardQuery({ date_range: RANGE, filters: [], ...body }),
    site,
    NOW,
  );
  if (built.include.time_labels) built.include.time_label_result_indices = true;
  return toResponse(await runQuery(db, built, { rollups }), SITE) as {
    results: {
      dimensions: unknown[];
      metrics: unknown[];
      comparison?: { metrics: unknown[]; change: unknown[] };
    }[];
    meta: Record<string, unknown>;
    query: Record<string, unknown>;
    comparison_results?: unknown[];
  };
}

const both = (
  name: string,
  body: Record<string, unknown>,
  check: (r: Awaited<ReturnType<typeof query>>) => void,
) => {
  it(`${name} (raw)`, async () => check(await query(body, false)));
  it(`${name} (rollups)`, async () => check(await query(body, true)));
};

describe("sessions and events", () => {
  it("stores one session per visit with Plausible semantics", () => {
    const sessions = db.sqlite
      .prepare(
        "SELECT entry_page, exit_page, pageviews, events, duration, is_bounce, source FROM sessions ORDER BY start",
      )
      .all();
    expect(sessions).toEqual([
      {
        entry_page: "/",
        exit_page: "/download",
        pageviews: 2,
        events: 3,
        duration: 90,
        is_bounce: 0,
        source: "Google",
      },
      {
        entry_page: "/",
        exit_page: "/",
        pageviews: 1,
        events: 1,
        duration: 0,
        is_bounce: 1,
        source: "Hacker News",
      },
      {
        entry_page: "/docs",
        exit_page: "/",
        pageviews: 2,
        events: 2,
        duration: 30,
        is_bounce: 0,
        source: "newsletter",
      },
      {
        entry_page: "/download",
        exit_page: "/download",
        pageviews: 1,
        events: 2,
        duration: 10,
        is_bounce: 0,
        source: "",
      },
    ]);
  });

  it("folds engagement into the pageview row", () => {
    const rows = db.sqlite
      .prepare(
        "SELECT name, pathname, sd, et FROM events WHERE sd IS NOT NULL ORDER BY id",
      )
      .all();
    expect(rows).toEqual([
      { name: "pageview", pathname: "/", sd: 50, et: 20000 },
      { name: "pageview", pathname: "/download", sd: 90, et: 10000 },
      { name: "pageview", pathname: "/", sd: 30, et: 5000 },
    ]);
  });
});

describe("query API", () => {
  both(
    "top stats with comparison",
    {
      metrics: [
        "visitors",
        "visits",
        "pageviews",
        "views_per_visit",
        "bounce_rate",
        "visit_duration",
      ],
      include: { compare: "previous_period", imports_meta: true },
    },
    (r) => {
      expect(r.results).toEqual([
        {
          dimensions: [],
          metrics: [4, 4, 6, 1.5, 25, 33],
          comparison: {
            dimensions: [],
            metrics: [0, 0, 0, 0, 0, 0],
            change: [100, 100, 100, 100, null, 100],
          },
        },
      ]);
      expect(r.query.date_range).toEqual([
        "2026-11-20T00:00:00Z",
        "2026-11-21T23:59:59Z",
      ]);
      expect(r.query.comparison_date_range).toEqual([
        "2026-11-18T00:00:00Z",
        "2026-11-19T23:59:59Z",
      ]);
      expect(r.meta).toEqual({
        imports_included: false,
        imports_skip_reason: "no_imported_data",
      });
    },
  );

  both(
    "main graph",
    {
      metrics: ["visitors"],
      dimensions: ["time:day"],
      include: {
        time_labels: true,
        partial_time_labels: true,
        empty_metrics: true,
        present_index: true,
      },
    },
    (r) => {
      expect(r.results).toEqual([
        { dimensions: ["2026-11-20"], metrics: [2] },
        { dimensions: ["2026-11-21"], metrics: [2] },
      ]);
      expect(r.meta).toMatchObject({
        time_labels: ["2026-11-20", "2026-11-21"],
        time_label_result_indices: [0, 1],
        empty_metrics: [0],
        partial_time_labels: [],
        present_index: null,
      });
    },
  );

  both(
    "sources breakdown",
    { metrics: ["visitors", "percentage"], dimensions: ["visit:source"] },
    (r) => {
      expect(r.results).toEqual([
        { dimensions: ["Direct / None"], metrics: [1, 25] },
        { dimensions: ["Google"], metrics: [1, 25] },
        { dimensions: ["Hacker News"], metrics: [1, 25] },
        { dimensions: ["newsletter"], metrics: [1, 25] },
      ]);
    },
  );

  both(
    "pages breakdown with time on page and scroll depth",
    {
      metrics: [
        "visitors",
        "percentage",
        "pageviews",
        "bounce_rate",
        "time_on_page",
        "scroll_depth",
      ],
      dimensions: ["event:page"],
    },
    (r) => {
      expect(r.results).toEqual([
        { dimensions: ["/"], metrics: [3, 75, 3, 50, 13, 40] },
        { dimensions: ["/download"], metrics: [2, 50, 2, 0, 10, 90] },
        { dimensions: ["/docs"], metrics: [1, 25, 1, 0, null, null] },
      ]);
    },
  );

  both(
    "exit pages",
    {
      metrics: ["visitors", "visits", "exit_rate"],
      dimensions: ["visit:exit_page"],
      filters: [["is_not", "visit:exit_page", [""]]],
    },
    (r) => {
      expect(r.results).toEqual([
        { dimensions: ["/"], metrics: [2, 2, 66.7] },
        { dimensions: ["/download"], metrics: [2, 2, 100] },
      ]);
    },
  );

  both(
    "countries",
    {
      metrics: ["visitors", "percentage"],
      dimensions: ["visit:country_name", "visit:country"],
      filters: [["is_not", "visit:country", ["\u0000\u0000", "ZZ"]]],
    },
    (r) => {
      expect(r.results).toEqual([
        { dimensions: ["Germany", "DE"], metrics: [2, 66.67] },
        { dimensions: ["United States", "US"], metrics: [1, 33.33] },
      ]);
    },
  );

  both(
    "goal conversions",
    {
      metrics: ["visitors", "events", "conversion_rate"],
      dimensions: ["event:goal"],
    },
    (r) => {
      expect(r.results).toEqual([
        { dimensions: ["Download ISO"], metrics: [1, 1, 25] },
        { dimensions: ["Outbound Link: Click"], metrics: [1, 1, 25] },
      ]);
    },
  );

  both(
    "custom property breakdown",
    {
      metrics: ["visitors", "events", "percentage"],
      dimensions: ["event:props:placement"],
    },
    (r) => {
      expect(r.results).toEqual([
        { dimensions: ["(none)"], metrics: [4, 7, 100] },
        { dimensions: ["hero"], metrics: [1, 1, 25] },
      ]);
    },
  );

  it("filters by goal with conversion rate", async () => {
    const r = await query({
      metrics: ["visitors", "events", "conversion_rate"],
      filters: [["is", "event:goal", ["Download ISO"]]],
    });
    expect(r.results[0]?.metrics).toEqual([1, 1, 25]);
  });

  it("group conversion rate per source", async () => {
    const r = await query({
      metrics: ["visitors", "group_conversion_rate"],
      dimensions: ["visit:source"],
      filters: [["is", "event:goal", ["Download ISO"]]],
    });
    expect(r.results).toEqual([{ dimensions: ["Google"], metrics: [1, 100] }]);
  });

  it("supports has_not_done, contains and wildcard filters", async () => {
    const notDone = await query({
      metrics: ["visitors"],
      filters: [["has_not_done", ["is", "event:goal", ["Download ISO"]]]],
    });
    expect(notDone.results[0]?.metrics).toEqual([3]);
    const contains = await query({
      metrics: ["visitors"],
      filters: [["contains", "event:page", ["down"]]],
    });
    expect(contains.results[0]?.metrics).toEqual([2]);
    const wildcard = await query({
      metrics: ["pageviews"],
      filters: [["matches_wildcard", "event:page", ["/d*"]]],
    });
    expect(wildcard.results[0]?.metrics).toEqual([3]);
    const regex = await query({
      metrics: ["pageviews"],
      filters: [["matches", "event:page", ["^/doc"]]],
    });
    expect(regex.results[0]?.metrics).toEqual([1]);
    const browser = await query({
      metrics: ["visitors"],
      dimensions: ["visit:browser"],
      filters: [["is_not", "visit:browser", ["Chrome"]]],
    });
    expect(browser.results).toEqual([
      { dimensions: ["Firefox"], metrics: [2] },
      { dimensions: ["Safari"], metrics: [1] },
    ]);
  });

  it("bounce rate only counts sessions entering on the filtered page", async () => {
    const r = await query({
      metrics: [
        "visitors",
        "visits",
        "pageviews",
        "bounce_rate",
        "scroll_depth",
        "time_on_page",
      ],
      filters: [["is", "event:page", ["/"]]],
    });
    expect(r.results[0]?.metrics).toEqual([3, 3, 3, 50, 40, 13]);
  });

  it("compares breakdowns row by row", async () => {
    const r = await query({
      date_range: ["2026-11-21", "2026-11-21"],
      metrics: ["visitors"],
      dimensions: ["event:page"],
      include: { compare: ["2026-11-20", "2026-11-20"] },
    });
    expect(r.results).toEqual([
      {
        dimensions: ["/"],
        metrics: [1],
        comparison: { dimensions: ["/"], metrics: [2], change: [-50] },
      },
      {
        dimensions: ["/docs"],
        metrics: [1],
        comparison: { dimensions: ["/docs"], metrics: [0], change: [100] },
      },
      {
        dimensions: ["/download"],
        metrics: [1],
        comparison: { dimensions: ["/download"], metrics: [1], change: [0] },
      },
    ]);
  });

  it("returns timeseries comparisons separately", async () => {
    const r = await query({
      date_range: ["2026-11-21", "2026-11-21"],
      metrics: ["visitors"],
      dimensions: ["time:day"],
      include: { time_labels: true, compare: "previous_period" },
    });
    expect(r.comparison_results).toEqual([
      { dimensions: ["2026-11-20"], metrics: [2], change: [0] },
    ]);
    expect(r.meta.comparison_time_labels).toEqual(["2026-11-20"]);
  });

  it("smears visitors across hourly buckets", async () => {
    const r = await query({
      date_range: ["2026-11-20", "2026-11-20"],
      metrics: ["visitors", "pageviews"],
      dimensions: ["time:hour"],
    });
    expect(r.results).toEqual([
      { dimensions: ["2026-11-20 10:00:00"], metrics: [1, 2] },
      { dimensions: ["2026-11-20 11:00:00"], metrics: [1, 1] },
    ]);
  });

  it("rejects invalid metric combinations", async () => {
    await expect(query({ metrics: ["scroll_depth"] })).rejects.toThrow(
      "can only be queried with event:page",
    );
    await expect(
      query({ metrics: ["bounce_rate"], dimensions: ["event:props:url"] }),
    ).rejects.toThrow(
      "Session metric(s) `bounce_rate` cannot be queried along with event dimension(s) `event:props:url`",
    );
  });
});

describe("rollups", () => {
  it("materializes settled days and reads them instead of raw rows", async () => {
    db.log.length = 0;
    await query({
      metrics: ["visitors", "percentage"],
      dimensions: ["visit:source"],
    });
    expect(
      db.sqlite.prepare("SELECT count(*) AS n FROM rollup_days").all(),
    ).toEqual([{ n: 9 }]);
    const statement = db.log.find((sql) => sql.includes("visit:source"));
    expect(statement).toContain("FROM rollups WHERE dimset = 's:visit:source'");
    expect(statement).not.toContain("FROM sessions s");
  });
});

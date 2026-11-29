import { beforeAll, describe, expect, it } from "vitest";
import {
  acquisition,
  browserName,
  type CloudflareRow,
  deviceName,
  osName,
  toImportedRows,
} from "../src/imports/cloudflare";
import { importStatements } from "../src/imports/sql";
import { dateWindows, fetchComplete } from "../src/imports/windows";
import { resetSaltCache } from "../src/ingest/visitor";
import { buildQuery } from "../src/stats/query/builder";
import { parseDashboardQuery } from "../src/stats/query/parse";
import { toResponse } from "../src/stats/query/result";
import { runQuery } from "../src/stats/query/runner";
import { ensureRollups } from "../src/stats/rollup/materialize";
import { loadSite, plausibleSite, siteData } from "../src/stats/site";
import { createD1, type TestD1 } from "./support/d1";
import { SITE, track, UA } from "./support/track";

const at = (iso: string) => Date.parse(iso) / 1000;
const NOW = at("2026-11-29T12:00:00Z");

const cf = (
  date: string,
  count: number,
  visits: number,
  overrides: Partial<CloudflareRow["dimensions"]> = {},
): CloudflareRow => ({
  count,
  sum: { visits },
  dimensions: {
    date,
    requestPath: "/",
    refererHost: "",
    countryName: "IN",
    userAgentBrowser: "Chrome",
    userAgentOS: "Linux",
    deviceType: "desktop",
    ...overrides,
  },
});

const CLOUDFLARE_ROWS = [
  cf("2026-11-10", 30, 20, { refererHost: "news.ycombinator.com" }),
  cf("2026-11-10", 20, 0, {
    requestPath: "/download",
    refererHost: "crownos.org",
  }),
  cf("2026-11-11", 10, 10, {
    userAgentBrowser: "MobileSafari",
    userAgentOS: "iOS",
    deviceType: "mobile",
    countryName: "US",
  }),
  cf("2026-11-12", 40, 40, { userAgentBrowser: "ChromeHeadless" }),
];

describe("Cloudflare mapping", () => {
  it("maps user agent families to the native parser's names", () => {
    expect(browserName("ChromeMobile")).toBe("Chrome");
    expect(browserName("MobileSafari")).toBe("Safari");
    expect(browserName("Edge")).toBe("Microsoft Edge");
    expect(browserName("SamsungInternet")).toBe("Samsung Browser");
    expect(browserName("ChromeMobileWebview")).toBe("Mobile App");
    expect(browserName("Unknown")).toBe("");
    expect(osName("MacOSX")).toBe("Mac");
    expect(osName("Linux")).toBe("GNU/Linux");
    expect(deviceName("desktop")).toBe("Desktop");
    expect(deviceName("tablet")).toBe("Tablet");
  });

  it("classifies referrer hosts like live ingestion", () => {
    expect(acquisition("news.ycombinator.com", SITE)).toEqual({
      source: "Hacker News",
      referrer: "news.ycombinator.com",
      channel: "Organic Social",
    });
    expect(acquisition("www.google.com", SITE).source).toBe("Google");
    expect(acquisition("", SITE)).toEqual({
      source: "",
      referrer: "",
      channel: "Direct",
    });
    expect(acquisition("crownos.org", SITE).source).toBe("");
    expect(acquisition("ramakrishnan.crownos.org", SITE).source).toBe("");
  });

  it("aggregates rows per dimension and drops automation", () => {
    const result = toImportedRows(CLOUDFLARE_ROWS, SITE);
    expect(result).toMatchObject({
      pageviews: 60,
      visits: 30,
      days: 2,
      excludedPageviews: 40,
    });
    const find = (dimset: string, day: string, v0 = "") =>
      result.rows.find(
        (r) => r.dimset === dimset && r.day === day && r.v0 === v0,
      );
    expect(find("s:", "2026-11-10")).toMatchObject({
      visitors: 20,
      visits: 20,
      pageviews: 50,
    });
    expect(find("s:visit:source", "2026-11-10", "Hacker News")).toMatchObject({
      visitors: 20,
    });
    expect(
      find("s:visit:entry_page", "2026-11-10", "/download"),
    ).toBeUndefined();
    expect(find("e:event:page", "2026-11-10", "/download")).toMatchObject({
      pageviews: 20,
      visitors: 20,
      visits: 0,
    });
    expect(find("s:visit:country", "2026-11-11", "US")).toMatchObject({
      v1: "United States",
      visits: 10,
    });
    expect(find("s:visit:browser", "2026-11-11", "Safari")).toBeDefined();
    expect(result.rows.some((r) => r.day === "2026-11-12")).toBe(false);
  });
});

describe("import windows", () => {
  it("splits ranges into bounded windows", () => {
    expect(dateWindows("2026-09-29", "2026-11-28", 31)).toEqual([
      ["2026-09-29", "2026-10-29"],
      ["2026-10-30", "2026-11-28"],
    ]);
  });

  it("splits a window again when the result hits the limit", async () => {
    const calls: string[] = [];
    const rows = await fetchComplete(
      ["2026-11-01", "2026-11-04"],
      2,
      async ([from, to]) => {
        calls.push(`${from}..${to}`);
        return from === to ? [from] : [from, to];
      },
    );
    expect(rows).toEqual([
      "2026-11-01",
      "2026-11-02",
      "2026-11-03",
      "2026-11-04",
    ]);
    expect(calls[0]).toBe("2026-11-01..2026-11-04");
  });
});

let db: TestD1;

async function importCloudflare() {
  const { rows } = toImportedRows(CLOUDFLARE_ROWS, SITE);
  const statements = importStatements(rows, {
    source: "cloudflare",
    from: "2026-11-01",
    to: "2026-11-19",
    now: NOW,
  });
  for (const sql of statements) db.sqlite.exec(sql);
}

beforeAll(async () => {
  resetSaltCache();
  db = createD1();
  await track(db, {
    at: at("2026-11-20T10:00:00Z"),
    path: "/",
    referrer: "https://news.ycombinator.com/",
    ua: UA.chromeLinux,
  });
  await track(db, {
    at: at("2026-11-20T10:00:40Z"),
    path: "/download",
    ua: UA.chromeLinux,
  });
  await track(db, {
    at: at("2026-11-21T09:00:00Z"),
    path: "/",
    ua: UA.firefoxWindows,
    ip: "198.51.100.9",
  });
  await importCloudflare();
  await importCloudflare();
});

async function query(body: Record<string, unknown>) {
  const site = await loadSite(db, SITE);
  const built = await buildQuery(
    parseDashboardQuery({ filters: [], include: { imports: true }, ...body }),
    siteData(db, site, null),
    NOW,
  );
  return toResponse(await runQuery(db, built), SITE) as {
    results: { dimensions: unknown[]; metrics: unknown[] }[];
    meta: Record<string, unknown>;
  };
}

describe("imported data in queries", () => {
  it("is idempotent and extends statsBegin", async () => {
    const totals = db.sqlite
      .prepare("SELECT pageviews, visits, first_day, last_day FROM import_runs")
      .all();
    expect(totals).toEqual([
      {
        pageviews: 60,
        visits: 30,
        first_day: "2026-11-10",
        last_day: "2026-11-11",
      },
    ]);
    const site = plausibleSite(await loadSite(db, SITE), NOW);
    expect(site.statsBegin).toBe("2026-11-10");
    expect(site.nativeStatsBegin).toBe("2026-11-20");
  });

  it("combines imported and native top stats, excluding imported days from bounce and duration", async () => {
    const r = await query({
      date_range: ["2026-11-01", "2026-11-28"],
      metrics: [
        "visitors",
        "visits",
        "pageviews",
        "bounce_rate",
        "visit_duration",
      ],
    });
    expect(r.results[0]?.metrics).toEqual([32, 32, 63, 50, 20]);
    expect(r.meta).toEqual({ imports_included: true });
  });

  it("reports bounce rate and duration as unavailable when only imported days are in range", async () => {
    const r = await query({
      date_range: ["2026-11-01", "2026-11-12"],
      metrics: ["visitors", "bounce_rate", "visit_duration"],
    });
    expect(r.results[0]?.metrics).toEqual([30, null, null]);
  });

  it("combines breakdowns and the graph", async () => {
    const sources = await query({
      date_range: "month",
      metrics: ["visitors", "percentage"],
      dimensions: ["visit:source"],
    });
    expect(sources.results).toEqual([
      { dimensions: ["Hacker News"], metrics: [21, 65.63] },
      { dimensions: ["Direct / None"], metrics: [11, 34.38] },
    ]);
    const graph = await query({
      date_range: ["2026-11-10", "2026-11-21"],
      metrics: ["visitors"],
      dimensions: ["time:day"],
    });
    expect(graph.results).toEqual([
      { dimensions: ["2026-11-10"], metrics: [20] },
      { dimensions: ["2026-11-11"], metrics: [10] },
      { dimensions: ["2026-11-20"], metrics: [1] },
      { dimensions: ["2026-11-21"], metrics: [1] },
    ]);
    const devices = await query({
      date_range: "month",
      metrics: ["visitors"],
      dimensions: ["visit:device"],
    });
    expect(devices.results).toEqual([
      { dimensions: ["Desktop"], metrics: [22] },
      { dimensions: ["Mobile"], metrics: [10] },
    ]);
  });

  it("keeps filtered and unsupported queries on native data only", async () => {
    const filtered = await query({
      date_range: "month",
      metrics: ["visitors"],
      filters: [["is", "visit:source", ["Hacker News"]]],
    });
    expect(filtered.results[0]?.metrics).toEqual([1]);
    expect(filtered.meta).toMatchObject({
      imports_included: false,
      imports_skip_reason: "unsupported_query",
    });

    const versions = await query({
      date_range: "month",
      metrics: ["visitors"],
      dimensions: ["visit:browser_version", "visit:browser"],
    });
    expect(versions.meta).toMatchObject({
      imports_included: false,
      imports_skip_reason: "no_imported_data",
    });

    const hourly = await query({
      date_range: ["2026-11-10", "2026-11-10"],
      metrics: ["visitors"],
      dimensions: ["time:hour"],
    });
    expect(hourly.results).toEqual([]);
    expect(hourly.meta).toMatchObject({
      imports_skip_reason: "unsupported_interval",
    });

    const disabled = await query({
      date_range: "month",
      metrics: ["visitors"],
      include: { imports: false, imports_meta: true },
    });
    expect(disabled.results[0]?.metrics).toEqual([2]);
  });

  it("is never touched by the rollup builder", async () => {
    await ensureRollups(db, NOW);
    expect(
      db.sqlite
        .prepare("SELECT count(*) AS n FROM rollup_days WHERE built_at > 0")
        .all(),
    ).toEqual([{ n: 9 }]);
    expect(
      db.sqlite
        .prepare("SELECT sum(pageviews) AS p FROM imported WHERE dimset = 'e:'")
        .all(),
    ).toEqual([{ p: 60 }]);
    const r = await query({
      date_range: ["2026-11-01", "2026-11-28"],
      metrics: ["visitors", "pageviews"],
    });
    expect(r.results[0]?.metrics).toEqual([32, 63]);
  });
});

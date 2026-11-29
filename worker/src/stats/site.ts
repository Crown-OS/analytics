import { loadGoals } from "./goals";
import type { SiteData } from "./query/builder";
import type { Day, Goal } from "./query/types";
import { loadSegmentFilters } from "./segments-store";
import { addDays, toDay } from "./time/dates";

export type ImportedRange = { first: Day; last: Day; importedAt: number };

export type Site = {
  domain: string;
  goals: Goal[];
  statsStart: Day | null;
  nativeStatsStart: Day | null;
  imported: ImportedRange | null;
  allowedProps: string[];
};

const CACHE_MS = 60_000;
let cached: { site: Site; expires: number } | null = null;

async function loadStatsStart(db: D1Database) {
  const row = await db
    .prepare("SELECT min(ts) AS first FROM events")
    .first<{ first: number | null }>();
  return row?.first ? toDay(row.first) : null;
}

type ImportRow = { first_day: Day; last_day: Day; imported_at: number };

async function loadImported(
  db: D1Database,
  nativeStart: Day | null,
): Promise<ImportedRange | null> {
  const row = await db
    .prepare(
      "SELECT min(first_day) AS first_day, max(last_day) AS last_day, max(imported_at) AS imported_at FROM import_runs",
    )
    .first<ImportRow>();
  if (!row?.first_day) return null;
  const lastBeforeNative = nativeStart
    ? addDays(nativeStart, -1)
    : row.last_day;
  const last =
    row.last_day < lastBeforeNative ? row.last_day : lastBeforeNative;
  return last >= row.first_day
    ? { first: row.first_day, last, importedAt: row.imported_at }
    : null;
}

async function loadAllowedProps(db: D1Database) {
  const { results } = await db
    .prepare("SELECT name FROM allowed_props ORDER BY name")
    .all<{ name: string }>();
  return results.map((row) => row.name);
}

export async function loadSite(db: D1Database, domain: string): Promise<Site> {
  if (cached && cached.expires > Date.now() && cached.site.domain === domain)
    return cached.site;
  const [goals, nativeStatsStart, allowedProps] = await Promise.all([
    loadGoals(db),
    loadStatsStart(db),
    loadAllowedProps(db),
  ]);
  const imported = await loadImported(db, nativeStatsStart);
  const statsStart = imported?.first ?? nativeStatsStart;
  const site = {
    domain,
    goals,
    statsStart,
    nativeStatsStart,
    imported,
    allowedProps,
  };
  cached = { site, expires: Date.now() + CACHE_MS };
  return site;
}

export const siteData = (
  db: D1Database,
  site: Site,
  email: string | null,
): SiteData => ({
  goals: site.goals,
  statsStart: site.statsStart,
  imported: site.imported
    ? { first: site.imported.first, last: site.imported.last }
    : null,
  loadSegments: (ids) => loadSegmentFilters(db, ids, email),
});

export function plausibleSite(site: Site, now: number) {
  const begin = site.statsStart ?? toDay(now);
  return {
    domain: site.domain,
    offset: 0,
    hasGoals: site.goals.length > 0,
    hasProps: site.allowedProps.length > 0,
    funnelsAvailable: false,
    propsAvailable: true,
    explorationAvailable: false,
    explorationJourneyEndEvent: "",
    explorationMaxJourneySteps: 0,
    siteSegmentsAvailable: true,
    siteAnnotationsAvailable: true,
    conversionsOptedOut: false,
    funnelsOptedOut: false,
    propsOptedOut: false,
    revenueGoals: [],
    funnels: [],
    statsBegin: begin,
    nativeStatsBegin: site.nativeStatsStart ?? toDay(now),
    embedded: false,
    isDbip: false,
    flags: {},
    shared: false,
    isConsolidatedView: false,
    showEmailReportsCta: false,
  };
}

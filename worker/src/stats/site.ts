import { loadGoals } from "./goals";
import type { SiteData } from "./query/builder";
import type { Day, Goal } from "./query/types";
import { loadSegmentFilters } from "./segments-store";
import { toDay } from "./time/dates";

export type Site = {
  domain: string;
  goals: Goal[];
  statsStart: Day | null;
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

async function loadAllowedProps(db: D1Database) {
  const { results } = await db
    .prepare("SELECT name FROM allowed_props ORDER BY name")
    .all<{ name: string }>();
  return results.map((row) => row.name);
}

export async function loadSite(db: D1Database, domain: string): Promise<Site> {
  if (cached && cached.expires > Date.now() && cached.site.domain === domain)
    return cached.site;
  const [goals, statsStart, allowedProps] = await Promise.all([
    loadGoals(db),
    loadStatsStart(db),
    loadAllowedProps(db),
  ]);
  const site = { domain, goals, statsStart, allowedProps };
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
    nativeStatsBegin: begin,
    embedded: false,
    isDbip: false,
    flags: {},
    shared: false,
    isConsolidatedView: false,
    showEmailReportsCta: false,
  };
}

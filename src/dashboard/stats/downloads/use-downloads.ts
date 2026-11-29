import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { type QueryApiResponse, stats } from "../../api";
import type { DashboardState } from "../../dashboard-state";
import { useDashboardStateContext } from "../../dashboard-state-context";
import { getStaleTime } from "../../hooks/api-client";
import { type PlausibleSite, useSiteContext } from "../../site-context";
import {
  type ApiFilter,
  createStatsQuery,
  type ReportParams,
  type StatsQuery,
} from "../../stats-query";
import { toDateRange } from "./date-range";
import {
  type DateRange,
  DOWNLOAD_GOAL,
  fetchServedDownloads,
  MIRROR_PROP,
  type ServedDownloads,
} from "./downloads-api";

export const DOWNLOAD_GOAL_FILTER: ApiFilter = [
  "is",
  "event:goal",
  [DOWNLOAD_GOAL],
];

export type DownloadClicks = {
  events: number;
  visitors: number;
  byDay: Map<string, number>;
};

function withoutComparison(statsQuery: StatsQuery): StatsQuery {
  return { ...statsQuery, include: { ...statsQuery.include, compare: null } };
}

function buildQuery(
  dashboardState: DashboardState,
  reportParams: ReportParams,
): StatsQuery {
  return withoutComparison(createStatsQuery(dashboardState, reportParams));
}

function useStaleTime() {
  const site = useSiteContext();
  const { dashboardState } = useDashboardStateContext();
  return getStaleTime({
    siteTimezoneOffset: site.offset,
    siteStatsBegin: site.statsBegin,
    ...dashboardState,
  });
}

async function fetchDateRange(
  site: PlausibleSite,
  dashboardState: DashboardState,
): Promise<DateRange> {
  const response = await stats<QueryApiResponse>(
    site,
    buildQuery(
      { ...dashboardState, filters: [] },
      {
        metrics: ["visitors"],
        dimensions: [],
      },
    ),
  );
  return toDateRange(response.query.date_range);
}

async function fetchClicks(
  site: PlausibleSite,
  dashboardState: DashboardState,
): Promise<DownloadClicks> {
  const reportParams: ReportParams = {
    metrics: ["events", "visitors"],
    dimensions: [],
    alwaysOnFilters: [DOWNLOAD_GOAL_FILTER],
  };
  const [aggregate, timeseries] = await Promise.all([
    stats<QueryApiResponse>(site, buildQuery(dashboardState, reportParams)),
    stats<QueryApiResponse>(
      site,
      buildQuery(dashboardState, { ...reportParams, dimensions: ["time:day"] }),
    ),
  ]);
  const [events, visitors] = aggregate.results[0]?.metrics ?? [];
  const byDay = new Map<string, number>();
  for (const row of timeseries.results) {
    if (row) {
      byDay.set(row.dimensions[0].slice(0, 10), Number(row.metrics[0] ?? 0));
    }
  }
  return {
    events: Number(events ?? 0),
    visitors: Number(visitors ?? 0),
    byDay,
  };
}

async function fetchMirrorClicks(
  site: PlausibleSite,
  dashboardState: DashboardState,
): Promise<Map<string, number>> {
  const response = await stats<QueryApiResponse>(
    site,
    buildQuery(dashboardState, {
      metrics: ["events"],
      dimensions: [`event:props:${MIRROR_PROP}`],
      alwaysOnFilters: [DOWNLOAD_GOAL_FILTER],
    }),
  );
  const byMirror = new Map<string, number>();
  for (const row of response.results) {
    if (row) byMirror.set(row.dimensions[0], Number(row.metrics[0] ?? 0));
  }
  return byMirror;
}

export function useDownloadsDateRange(enabled: boolean) {
  const site = useSiteContext();
  const { dashboardState } = useDashboardStateContext();
  const { period, date, from, to } = dashboardState;
  return useQuery({
    enabled,
    queryKey: ["downloads-date-range", { period, date, from, to }],
    queryFn: () => fetchDateRange(site, dashboardState),
    staleTime: useStaleTime(),
    placeholderData: keepPreviousData,
  });
}

export function useDownloadClicks(enabled: boolean) {
  const site = useSiteContext();
  const { dashboardState } = useDashboardStateContext();
  return useQuery({
    enabled,
    queryKey: ["downloads-clicks", { dashboardState }],
    queryFn: () => fetchClicks(site, dashboardState),
    staleTime: useStaleTime(),
    placeholderData: keepPreviousData,
  });
}

export function useServedDownloads(dateRange: DateRange | undefined) {
  return useQuery<ServedDownloads>({
    enabled: !!dateRange,
    queryKey: ["downloads-served", dateRange],
    queryFn: () => fetchServedDownloads(dateRange as DateRange),
    staleTime: 5 * 60 * 1000,
    placeholderData: keepPreviousData,
  });
}

export function useMirrorClicks(enabled: boolean) {
  const site = useSiteContext();
  const { dashboardState } = useDashboardStateContext();
  return useQuery({
    enabled,
    queryKey: ["downloads-mirror-clicks", { dashboardState }],
    queryFn: () => fetchMirrorClicks(site, dashboardState),
    staleTime: useStaleTime(),
    placeholderData: keepPreviousData,
  });
}

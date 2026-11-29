import classNames from "classnames";
import { type ReactNode, useMemo, useRef, useState } from "react";
import LazyLoader from "../../components/lazy-loader";
import { TabButton, TabWrapper } from "../../components/tabs";
import { useDashboardStateContext } from "../../dashboard-state-context";
import { useSiteContext } from "../../site-context";
import { now, parseNaiveDate } from "../../util/date";
import { isRealTimeDashboard } from "../../util/filters";
import * as storage from "../../util/storage";
import { useMainGraphWidth } from "../graph/main-graph";
import { ReportHeader } from "../reports/report-header";
import { ReportLayout } from "../reports/report-layout";
import { DOWNLOADS_GRAPH_HEIGHT, DownloadsGraph } from "./downloads-graph";
import {
  buildDownloadsPoints,
  clickToServedRate,
  DOWNLOAD_SERIES,
} from "./downloads-series";
import { DownloadsStats } from "./downloads-stats";
import { PlacementBreakdown } from "./placement-breakdown";
import { ServedBreakdown } from "./served-breakdown";
import { CountryIcon, ServedOsIcon, ServedSourceIcon } from "./served-icons";
import {
  useDownloadClicks,
  useDownloadsDateRange,
  useMirrorClicks,
  useServedDownloads,
} from "./use-downloads";

const formatSyncedDate = (date: string) =>
  parseNaiveDate(date).format("D MMM YYYY");

enum DownloadsTab {
  overTime = "over-time",
  sources = "sources",
  countries = "countries",
  operatingSystems = "operating-systems",
  placement = "placement",
}

const TABS = [
  { value: DownloadsTab.overTime, label: "Over time" },
  { value: DownloadsTab.sources, label: "Sources" },
  { value: DownloadsTab.countries, label: "Countries" },
  { value: DownloadsTab.operatingSystems, label: "Operating systems" },
  { value: DownloadsTab.placement, label: "Placement" },
];

const isDownloadsTab = (value: unknown): value is DownloadsTab =>
  Object.values<unknown>(DownloadsTab).includes(value);

function useStoredTab(domain: string) {
  const storageKey = storage.getDomainScopedStorageKey("downloadsTab", domain);
  const stored = storage.getItem(storageKey);
  const [tab, setTab] = useState<DownloadsTab>(
    isDownloadsTab(stored) ? stored : DownloadsTab.overTime,
  );
  const selectTab = (next: DownloadsTab) => {
    storage.setItem(storageKey, next);
    setTab(next);
  };
  return [tab, selectTab] as const;
}

export function Downloads() {
  const { dashboardState } = useDashboardStateContext();
  if (isRealTimeDashboard(dashboardState)) {
    return null;
  }
  return <DownloadsReport />;
}

function DownloadsReport() {
  const site = useSiteContext();
  const [tab, selectTab] = useStoredTab(site.domain);
  const [visible, setVisible] = useState(false);

  const dateRangeQuery = useDownloadsDateRange(visible);
  const clicksQuery = useDownloadClicks(visible);
  const servedQuery = useServedDownloads(dateRangeQuery.data);
  const mirrorClicksQuery = useMirrorClicks(
    visible && tab === DownloadsTab.sources,
  );

  const served = servedQuery.data;
  const clicks = clicksQuery.data;
  const syncedThrough = served?.synced_through ?? null;

  const stats = [
    { name: "Clicks", value: clicks?.events ?? null },
    {
      name: "Served downloads",
      value: served?.total ?? null,
      hint: syncedThrough
        ? `SourceForge synced through ${formatSyncedDate(syncedThrough)}`
        : undefined,
    },
    {
      name: "Click → served rate",
      value: clickToServedRate(served?.total, clicks?.events),
      format: "percentage" as const,
    },
  ];

  const servedTabProps = {
    isPending: !dateRangeQuery.data || servedQuery.isPending,
    isPlaceholderData: servedQuery.isPlaceholderData,
  };

  const content: Record<DownloadsTab, ReactNode> = {
    [DownloadsTab.overTime]: (
      <OverTime
        dateRange={dateRangeQuery.data}
        today={now(site.offset).format("YYYY-MM-DD")}
        served={served}
        clicks={clicks}
        isLoading={
          !dateRangeQuery.data || servedQuery.isPending || clicksQuery.isPending
        }
      />
    ),
    [DownloadsTab.sources]: (
      <ServedBreakdown
        {...servedTabProps}
        items={served?.sources}
        dimensionLabel="Source"
        renderIcon={ServedSourceIcon}
        clicks={mirrorClicksQuery.data}
      />
    ),
    [DownloadsTab.countries]: (
      <ServedBreakdown
        {...servedTabProps}
        items={served?.countries}
        dimensionLabel="Country"
        renderIcon={CountryIcon}
      />
    ),
    [DownloadsTab.operatingSystems]: (
      <ServedBreakdown
        {...servedTabProps}
        items={served?.operating_systems}
        dimensionLabel="Operating system"
        renderIcon={ServedOsIcon}
      />
    ),
    [DownloadsTab.placement]: <PlacementBreakdown />,
  };

  return (
    <ReportLayout
      testId="report-downloads"
      className="col-span-full"
      autoHeight
    >
      <ReportHeader>
        <TabWrapper>
          {TABS.map(({ value, label }) => (
            <TabButton
              key={value}
              active={tab === value}
              onClick={() => selectTab(value)}
            >
              {label}
            </TabButton>
          ))}
        </TabWrapper>
        {tab === DownloadsTab.overTime && <Legend />}
      </ReportHeader>
      <LazyLoader onVisible={() => setVisible(true)}>
        <div className="mt-3">
          <DownloadsStats stats={stats} />
        </div>
        <div className="mt-2 flex-1 flex flex-col">{content[tab]}</div>
        <ServedNote
          syncedThrough={syncedThrough}
          failed={servedQuery.isError}
          clicksFailed={
            clicksQuery.isError ||
            (tab === DownloadsTab.sources && mirrorClicksQuery.isError)
          }
        />
      </LazyLoader>
    </ReportLayout>
  );
}

function Legend() {
  return (
    <div className="hidden sm:flex items-baseline gap-x-4 text-xs font-medium text-gray-500 dark:text-gray-400">
      {DOWNLOAD_SERIES.map((series) => (
        <span key={series.key} className="flex items-center gap-x-1.5">
          <span
            className={classNames("size-2 rounded-full", series.legendClass)}
          />
          {series.label}
        </span>
      ))}
    </div>
  );
}

function OverTime({
  dateRange,
  today,
  served,
  clicks,
  isLoading,
}: {
  isLoading: boolean;
  today: string;
} & Partial<Parameters<typeof buildDownloadsPoints>[0]>) {
  const containerRef = useRef<HTMLDivElement>(null);
  const { width } = useMainGraphWidth(containerRef);
  const points = useMemo(
    () =>
      dateRange
        ? buildDownloadsPoints({ dateRange, today, served, clicks })
        : [],
    [dateRange, today, served, clicks],
  );

  return (
    <div
      ref={containerRef}
      className="relative w-full"
      style={{ height: DOWNLOADS_GRAPH_HEIGHT }}
    >
      {isLoading ? (
        <div className="flex h-full items-center justify-center">
          <div className="loading">
            <div />
          </div>
        </div>
      ) : (
        width > 0 && <DownloadsGraph width={width} points={points} />
      )}
    </div>
  );
}

function ServedNote({
  syncedThrough,
  failed,
  clicksFailed,
}: {
  syncedThrough: string | null;
  failed: boolean;
  clicksFailed: boolean;
}) {
  const synced = syncedThrough
    ? ` SourceForge is synced through ${formatSyncedDate(syncedThrough)}.`
    : "";
  return (
    <p className="mt-3 text-xs text-gray-500 dark:text-gray-400">
      {failed
        ? "Served downloads could not be loaded."
        : `Served downloads are ISO downloads that Cloudflare counts as they start and SourceForge reports daily. They ignore dashboard filters.${synced}`}
      {clicksFailed && " Download clicks could not be loaded."}
    </p>
  );
}

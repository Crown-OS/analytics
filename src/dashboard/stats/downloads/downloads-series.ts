import { eachDay } from "./date-range";
import type { DateRange, ServedDownloads } from "./downloads-api";
import type { DownloadClicks } from "./use-downloads";

export type DownloadsPoint = {
  date: string;
  served: number | null;
  clicks: number | null;
};

export const DOWNLOAD_SERIES = [
  {
    key: "served",
    label: "Served downloads",
    strokeClass: "stroke-emerald-500 dark:stroke-emerald-400",
    dotFillClass: "fill-emerald-500 dark:fill-emerald-400",
    legendClass: "bg-emerald-500 dark:bg-emerald-400",
    gradientColor: "#10b981",
  },
  {
    key: "clicks",
    label: "Clicks",
    strokeClass: "stroke-indigo-500 dark:stroke-indigo-400",
    dotFillClass: "fill-indigo-500 dark:fill-indigo-400",
    legendClass: "bg-indigo-500 dark:bg-indigo-400",
    gradientColor: "#4f46e5",
  },
] as const;

function isSynced(date: string, syncedThrough: string | null): boolean {
  return syncedThrough !== null && date <= syncedThrough;
}

export function buildDownloadsPoints({
  dateRange,
  today,
  served,
  clicks,
}: {
  dateRange: DateRange;
  today: string;
  served?: ServedDownloads;
  clicks?: DownloadClicks;
}): DownloadsPoint[] {
  const servedByDay = new Map(
    (served?.timeseries ?? []).map(({ date, served }) => [date, served]),
  );
  const syncedThrough = served?.synced_through ?? null;
  return eachDay(dateRange).map((date) => ({
    date,
    served: isSynced(date, syncedThrough) ? (servedByDay.get(date) ?? 0) : null,
    clicks: date > today ? null : (clicks?.byDay.get(date) ?? 0),
  }));
}

export function clickToServedRate(
  served: number | undefined,
  clicks: number | undefined,
): number | null {
  if (served === undefined || !clicks) {
    return null;
  }
  return (served / clicks) * 100;
}

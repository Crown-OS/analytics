import * as api from "../../api";

export const DOWNLOAD_GOAL = "Download ISO";
export const PLACEMENT_PROP = "placement";
export const MIRROR_PROP = "mirror";

export type DateRange = [string, string];

export type ServedBreakdownItem = { name: string; served: number };

export type ServedDownloads = {
  total: number;
  timeseries: { date: string; served: number }[];
  countries: ServedBreakdownItem[];
  operating_systems: ServedBreakdownItem[];
  sources: ServedBreakdownItem[];
  synced_through: string | null;
};

export function fetchServedDownloads([from, to]: DateRange) {
  const params = new URLSearchParams({ date_range: `${from},${to}` });
  return api.get(`/api/downloads?${params}`) as Promise<ServedDownloads>;
}

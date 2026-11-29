import { UNKNOWN } from "./sources";

type StatsResponse = {
  downloads?: [string, number][];
  oses_by_country?: Record<string, Record<string, number>>;
};

export type DownloadRow = { country: string; os: string; served: number };
export type DownloadDay = { date: string; total: number; rows: DownloadRow[] };

const statsUrl = (project: string, date: string) =>
  `https://sourceforge.net/projects/${encodeURIComponent(project)}/files/stats/json?start_date=${date}&end_date=${date}`;

function breakdownRows(
  byCountry: Record<string, Record<string, number>>,
): DownloadRow[] {
  return Object.entries(byCountry).flatMap(([country, oses]) =>
    Object.entries(oses)
      .filter(([, served]) => served > 0)
      .map(([os, served]) => ({
        country: country || UNKNOWN,
        os: os || UNKNOWN,
        served,
      })),
  );
}

function withUnattributed(rows: DownloadRow[], total: number) {
  const attributed = rows.reduce((sum, row) => sum + row.served, 0);
  const missing = total - attributed;
  return missing > 0
    ? [...rows, { country: UNKNOWN, os: UNKNOWN, served: missing }]
    : rows;
}

export async function fetchDownloadDay(
  project: string,
  date: string,
): Promise<DownloadDay> {
  const response = await fetch(statsUrl(project, date), {
    headers: { Accept: "application/json" },
  });
  if (!response.ok)
    throw new Error(`SourceForge stats ${date} returned ${response.status}`);
  const stats = (await response.json()) as StatsResponse;
  const total =
    stats.downloads?.reduce((sum, [, count]) => sum + count, 0) ?? 0;
  const rows = withUnattributed(
    breakdownRows(stats.oses_by_country ?? {}),
    total,
  );
  return { date, total, rows };
}

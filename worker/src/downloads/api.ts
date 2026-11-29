import type { Env } from "../env";
import { json } from "../http";
import { isIsoDate } from "./dates";
import {
  countryTotals,
  type DateRange,
  dailyTotals,
  latestSyncedDate,
  osTotals,
  sourceTotals,
} from "./repository";
import { syncDownloads } from "./sync";

function parseRange(url: URL): DateRange | null {
  const [from, to] = (url.searchParams.get("date_range") ?? "").split(",");
  if (!from || !to || !isIsoDate(from) || !isIsoDate(to) || from > to)
    return null;
  return { from, to };
}

async function downloadsReport(env: Env, range: DateRange) {
  const [timeseries, countries, operatingSystems, sources, syncedThrough] =
    await Promise.all([
      dailyTotals(env.DB, range),
      countryTotals(env.DB, range),
      osTotals(env.DB, range),
      sourceTotals(env.DB, range),
      latestSyncedDate(env.DB),
    ]);
  return {
    total: timeseries.reduce((sum, day) => sum + day.served, 0),
    timeseries,
    countries,
    operating_systems: operatingSystems,
    sources,
    synced_through: syncedThrough,
  };
}

export async function handleDownloadsApi(request: Request, env: Env, url: URL) {
  if (url.pathname === "/api/downloads/sync" && request.method === "POST") {
    await syncDownloads(env);
    return json({ synced_through: await latestSyncedDate(env.DB) });
  }
  if (url.pathname !== "/api/downloads" || request.method !== "GET")
    return json({ error: "Not found" }, { status: 404 });
  const range = parseRange(url);
  if (!range)
    return json(
      { error: "date_range must be YYYY-MM-DD,YYYY-MM-DD" },
      { status: 400 },
    );
  return json(await downloadsReport(env, range));
}

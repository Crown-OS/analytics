import type { Env } from "../env";
import { addDays, eachDate, toIsoDate } from "./dates";
import { saveDownloadDay, syncedDates } from "./repository";
import { fetchDownloadDay } from "./sourceforge";

const PROJECT_START = "2026-10-31";
const RESYNC_RECENT_DAYS = 3;
const MAX_DAYS_PER_RUN = 20;

function datesToSync(synced: Set<string>, today: string) {
  const recentFrom = addDays(today, -RESYNC_RECENT_DAYS);
  const yesterday = addDays(today, -1);
  return eachDate(PROJECT_START, yesterday)
    .filter((date) => date >= recentFrom || !synced.has(date))
    .reverse()
    .slice(0, MAX_DAYS_PER_RUN);
}

export async function syncDownloads(env: Env) {
  const today = toIsoDate(new Date());
  const synced = await syncedDates(env.DB, { from: PROJECT_START, to: today });
  for (const date of datesToSync(synced, today)) {
    const day = await fetchDownloadDay(env.SOURCEFORGE_PROJECT, date);
    await saveDownloadDay(env.DB, day);
  }
}

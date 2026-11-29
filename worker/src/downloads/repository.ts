import type { DownloadDay } from "./sourceforge";
import { DOWNLOAD_SOURCES } from "./sources";

export type DateRange = { from: string; to: string };
export type NamedCount = { name: string; served: number };
export type ServedRow = {
  date: string;
  source: string;
  country: string;
  os: string;
};

const SOURCEFORGE = DOWNLOAD_SOURCES.sourceforge;

export async function saveDownloadDay(db: D1Database, day: DownloadDay) {
  await db.batch([
    db
      .prepare("DELETE FROM served_downloads WHERE date = ? AND source = ?")
      .bind(day.date, SOURCEFORGE),
    ...day.rows.map((row) =>
      db
        .prepare(
          "INSERT INTO served_downloads (date, source, country, os, served) VALUES (?, ?, ?, ?, ?)",
        )
        .bind(day.date, SOURCEFORGE, row.country, row.os, row.served),
    ),
    db
      .prepare(
        "INSERT INTO sourceforge_days (date, total, synced_at) VALUES (?, ?, ?) ON CONFLICT(date) DO UPDATE SET total = excluded.total, synced_at = excluded.synced_at",
      )
      .bind(day.date, day.total, new Date().toISOString()),
  ]);
}

export async function countServedDownload(db: D1Database, row: ServedRow) {
  await db
    .prepare(
      "INSERT INTO served_downloads (date, source, country, os, served) VALUES (?, ?, ?, ?, 1) ON CONFLICT(date, source, country, os) DO UPDATE SET served = served + 1",
    )
    .bind(row.date, row.source, row.country, row.os)
    .run();
}

export async function syncedDates(db: D1Database, range: DateRange) {
  const { results } = await db
    .prepare("SELECT date FROM sourceforge_days WHERE date BETWEEN ? AND ?")
    .bind(range.from, range.to)
    .all<{ date: string }>();
  return new Set(results.map((row) => row.date));
}

export async function latestSyncedDate(db: D1Database) {
  return db
    .prepare("SELECT MAX(date) AS date FROM sourceforge_days")
    .first<string>("date");
}

export async function dailyTotals(db: D1Database, range: DateRange) {
  const { results } = await db
    .prepare(
      "SELECT date, SUM(served) AS served FROM served_downloads WHERE date BETWEEN ? AND ? GROUP BY date ORDER BY date",
    )
    .bind(range.from, range.to)
    .all<{ date: string; served: number }>();
  return results;
}

type Dimension = "country" | "os" | "source";

async function totalsBy(db: D1Database, column: Dimension, range: DateRange) {
  const { results } = await db
    .prepare(
      `SELECT ${column} AS name, SUM(served) AS served FROM served_downloads WHERE date BETWEEN ? AND ? GROUP BY ${column} ORDER BY served DESC, name`,
    )
    .bind(range.from, range.to)
    .all<NamedCount>();
  return results;
}

export const countryTotals = (db: D1Database, range: DateRange) =>
  totalsBy(db, "country", range);

export const osTotals = (db: D1Database, range: DateRange) =>
  totalsBy(db, "os", range);

export const sourceTotals = (db: D1Database, range: DateRange) =>
  totalsBy(db, "source", range);

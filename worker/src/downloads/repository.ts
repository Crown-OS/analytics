import type { DownloadDay } from "./sourceforge";

export type DateRange = { from: string; to: string };
export type NamedCount = { name: string; served: number };

export async function saveDownloadDay(db: D1Database, day: DownloadDay) {
  await db.batch([
    db
      .prepare("DELETE FROM sourceforge_downloads WHERE date = ?")
      .bind(day.date),
    ...day.rows.map((row) =>
      db
        .prepare(
          "INSERT INTO sourceforge_downloads (date, country, os, served) VALUES (?, ?, ?, ?)",
        )
        .bind(day.date, row.country, row.os, row.served),
    ),
    db
      .prepare(
        "INSERT INTO sourceforge_days (date, total, synced_at) VALUES (?, ?, ?) ON CONFLICT(date) DO UPDATE SET total = excluded.total, synced_at = excluded.synced_at",
      )
      .bind(day.date, day.total, new Date().toISOString()),
  ]);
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
      "SELECT date, total AS served FROM sourceforge_days WHERE date BETWEEN ? AND ? ORDER BY date",
    )
    .bind(range.from, range.to)
    .all<{ date: string; served: number }>();
  return results;
}

async function totalsBy(
  db: D1Database,
  column: "country" | "os",
  range: DateRange,
) {
  const { results } = await db
    .prepare(
      `SELECT ${column} AS name, SUM(served) AS served FROM sourceforge_downloads WHERE date BETWEEN ? AND ? GROUP BY ${column} ORDER BY served DESC, name`,
    )
    .bind(range.from, range.to)
    .all<NamedCount>();
  return results;
}

export const countryTotals = (db: D1Database, range: DateRange) =>
  totalsBy(db, "country", range);

export const osTotals = (db: D1Database, range: DateRange) =>
  totalsBy(db, "os", range);

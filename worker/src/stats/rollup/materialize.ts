import type { Day } from "../query/types";
import { addDays, dayEnd, dayStart, diffDays, toDay } from "../time/dates";
import { materializationSelects, ROLLUP_COLUMNS } from "./dimsets";

const SETTLE_SECONDS = 3600;
const MAX_DAYS_PER_RUN = 120;
const CLAIM_TIMEOUT_SECONDS = 600;

export const lastSettledDay = (now: number) =>
  toDay(now - SETTLE_SECONDS - 86400);

async function builtThrough(db: D1Database): Promise<Day | null> {
  const row = await db
    .prepare("SELECT max(day) AS day FROM rollup_days WHERE built_at > 0")
    .first<{ day: Day | null }>();
  return row?.day ?? null;
}

async function firstEventDay(db: D1Database): Promise<Day | null> {
  const row = await db
    .prepare("SELECT min(ts) AS first FROM events")
    .first<{ first: number | null }>();
  return row?.first ? toDay(row.first) : null;
}

const daysBetween = (from: Day, to: Day) =>
  Array.from({ length: diffDays(to, from) + 1 }, (_, i) => addDays(from, i));

async function claim(db: D1Database, days: Day[], now: number) {
  const values = days.map((day) => `('${day}', 0, ${now})`).join(", ");
  const result = await db
    .prepare(
      `INSERT INTO rollup_days (day, built_at, claimed_at) VALUES ${values} ON CONFLICT(day) DO UPDATE SET claimed_at = excluded.claimed_at WHERE rollup_days.built_at = 0 AND rollup_days.claimed_at < ${now - CLAIM_TIMEOUT_SECONDS}`,
    )
    .run();
  return result.meta.changes === days.length;
}

async function build(db: D1Database, from: Day, to: Day, now: number) {
  const days = daysBetween(from, to);
  if (!(await claim(db, days, now))) return false;
  await db.batch([
    db.prepare(`DELETE FROM rollups WHERE day >= '${from}' AND day <= '${to}'`),
    ...materializationSelects(dayStart(from), dayEnd(to)).map((select) =>
      db.prepare(`INSERT INTO rollups (${ROLLUP_COLUMNS}) ${select}`),
    ),
    db.prepare(
      `UPDATE rollup_days SET built_at = ${now} WHERE day >= '${from}' AND day <= '${to}'`,
    ),
  ]);
  return true;
}

export async function ensureRollups(
  db: D1Database,
  now: number,
): Promise<Day | null> {
  const settled = lastSettledDay(now);
  const through = await builtThrough(db);
  if (through !== null && through >= settled) return through;
  const from = through ? addDays(through, 1) : await firstEventDay(db);
  if (!from || from > settled) return through;
  const limit = addDays(from, MAX_DAYS_PER_RUN - 1);
  const to = limit < settled ? limit : settled;
  return (await build(db, from, to, now)) ? to : through;
}

export async function materializeCompletedDays(db: D1Database, now: number) {
  try {
    await ensureRollups(db, now);
  } catch (error) {
    console.error("rollup materialization failed", error);
  }
}

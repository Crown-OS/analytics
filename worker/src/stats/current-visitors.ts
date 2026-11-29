export async function currentVisitors(db: D1Database, now: number) {
  const row = await db
    .prepare(
      "SELECT count(DISTINCT user_id) AS n FROM events WHERE ts >= ? AND name != 'engagement'",
    )
    .bind(now - 5 * 60)
    .first<{ n: number }>();
  return row?.n ?? 0;
}

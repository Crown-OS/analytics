import { ownerId, type Viewer } from "./identity";
import { naiveIso } from "./time/naive";

export type SegmentType = "personal" | "site";

export type SegmentRow = {
  id: number;
  name: string;
  type: SegmentType;
  segment_data: string;
  owner_email: string | null;
  inserted_at: number;
  updated_at: number;
};

const VISIBLE = "(type = 'site' OR (type = 'personal' AND owner_email = ?))";

export function segmentResponse(row: SegmentRow, viewer: Viewer) {
  return {
    id: row.id,
    name: row.name,
    type: row.type,
    segment_data: JSON.parse(row.segment_data) as unknown,
    owner_id: ownerId(row.owner_email, viewer),
    owner_name: row.owner_email,
    inserted_at: naiveIso(row.inserted_at),
    updated_at: naiveIso(row.updated_at),
  };
}

export async function listSegments(db: D1Database, email: string) {
  const { results } = await db
    .prepare(
      `SELECT * FROM segments WHERE ${VISIBLE} ORDER BY updated_at DESC, id DESC`,
    )
    .bind(email)
    .all<SegmentRow>();
  return results;
}

export const getSegment = (db: D1Database, id: number, email: string) =>
  db
    .prepare(`SELECT * FROM segments WHERE id = ? AND ${VISIBLE}`)
    .bind(id, email)
    .first<SegmentRow>();

export const countSegments = async (db: D1Database) =>
  (
    await db
      .prepare("SELECT count(*) AS n FROM segments")
      .first<{ n: number }>()
  )?.n ?? 0;

export async function loadSegmentFilters(
  db: D1Database,
  ids: number[],
  email: string | null,
) {
  const placeholders = ids.map(() => "?").join(", ");
  const visible = email === null ? "1" : VISIBLE;
  const { results } = await db
    .prepare(
      `SELECT id, segment_data FROM segments WHERE id IN (${placeholders}) AND ${visible}`,
    )
    .bind(...ids, ...(email === null ? [] : [email]))
    .all<{ id: number; segment_data: string }>();
  return new Map(
    results.map((row) => [
      row.id,
      (JSON.parse(row.segment_data) as { filters?: unknown }).filters,
    ]),
  );
}

export async function insertSegment(
  db: D1Database,
  segment: {
    name: string;
    type: SegmentType;
    segmentData: unknown;
    email: string;
  },
  now: number,
) {
  return db
    .prepare(
      "INSERT INTO segments (name, type, segment_data, owner_email, inserted_at, updated_at) VALUES (?, ?, ?, ?, ?, ?) RETURNING *",
    )
    .bind(
      segment.name,
      segment.type,
      JSON.stringify(segment.segmentData),
      segment.email,
      now,
      now,
    )
    .first<SegmentRow>();
}

export async function updateSegment(
  db: D1Database,
  row: SegmentRow,
  email: string,
  now: number,
) {
  return db
    .prepare(
      "UPDATE segments SET name = ?, type = ?, segment_data = ?, owner_email = ?, updated_at = ? WHERE id = ? RETURNING *",
    )
    .bind(row.name, row.type, row.segment_data, email, now, row.id)
    .first<SegmentRow>();
}

export const deleteSegment = (db: D1Database, id: number) =>
  db.prepare("DELETE FROM segments WHERE id = ?").bind(id).run();

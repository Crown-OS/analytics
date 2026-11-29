import { json } from "../http";
import { ownerId, type Viewer } from "./identity";
import {
  buildRange,
  parseInputDateRange,
  parseRelativeDate,
} from "./query/period";
import { QueryError } from "./query/types";
import {
  dayStart,
  isDay,
  parseDateTime,
  parseNaiveDateTime,
  toDay,
} from "./time/dates";
import { naiveIso } from "./time/naive";

type Granularity = "date" | "minute";
type AnnotationType = "personal" | "site";

type AnnotationRow = {
  id: number;
  note: string;
  type: AnnotationType;
  datetime: number;
  granularity: Granularity;
  owner_email: string | null;
  inserted_at: number;
  updated_at: number;
};

type Params = Record<string, unknown>;

class InvalidAnnotation extends Error {}

const VISIBLE = "(type = 'site' OR (type = 'personal' AND owner_email = ?))";

const annotationResponse = (row: AnnotationRow, viewer: Viewer) => ({
  id: row.id,
  note: row.note,
  type: row.type,
  datetime:
    row.granularity === "date" ? toDay(row.datetime) : naiveIso(row.datetime),
  granularity: row.granularity,
  owner_id: ownerId(row.owner_email, viewer),
  owner_name: row.owner_email,
  inserted_at: naiveIso(row.inserted_at),
  updated_at: naiveIso(row.updated_at),
});

function validateNote(value: unknown) {
  if (typeof value !== "string" || value === "")
    throw new InvalidAnnotation("note can't be blank");
  if (new TextEncoder().encode(value).length > 255)
    throw new InvalidAnnotation("note should be at most 255 byte(s)");
  return value;
}

function validateType(value: unknown): AnnotationType {
  if (value === undefined || value === null)
    throw new InvalidAnnotation("type can't be blank");
  if (value !== "personal" && value !== "site")
    throw new InvalidAnnotation("type is invalid");
  return value;
}

function validateMoment(params: Params): {
  granularity: Granularity;
  datetime: number;
} {
  const { granularity, date, datetime } = params;
  if (granularity === undefined || granularity === null)
    throw new InvalidAnnotation("granularity can't be blank");
  if (granularity !== "date" && granularity !== "minute")
    throw new InvalidAnnotation("granularity is invalid");
  const hasDate = date !== undefined && date !== null;
  const hasDatetime = datetime !== undefined && datetime !== null;
  if (hasDate && hasDatetime)
    throw new InvalidAnnotation(
      "granularity expects either date or datetime to be set",
    );
  if (granularity === "date") {
    if (!hasDate)
      throw new InvalidAnnotation(
        "date must be supplied for chosen granularity",
      );
    if (typeof date !== "string" || !isDay(date))
      throw new InvalidAnnotation("date is invalid");
    return { granularity, datetime: dayStart(date) };
  }
  if (!hasDatetime)
    throw new InvalidAnnotation(
      "datetime must be supplied for chosen granularity",
    );
  const parsed =
    typeof datetime === "string"
      ? (parseDateTime(datetime) ?? parseNaiveDateTime(datetime))
      : null;
  if (parsed === null) throw new InvalidAnnotation("datetime is invalid");
  return { granularity, datetime: parsed };
}

async function readParams(request: Request): Promise<Params | null> {
  try {
    const body: unknown = await request.json();
    return body && typeof body === "object" && !Array.isArray(body)
      ? (body as Params)
      : null;
  } catch {
    return null;
  }
}

async function list(
  db: D1Database,
  url: URL,
  viewer: Viewer,
  statsStart: string | null,
  now: number,
) {
  const params = url.searchParams;
  const start = params.get("date_range_start");
  const end = params.get("date_range_end");
  const input = parseInputDateRange(
    start && end ? [start, end] : params.get("date_range"),
  );
  const range = buildRange(
    input,
    parseRelativeDate(params.get("relative_date")),
    now,
    statsStart,
  );
  const firstDate = dayStart(toDay(range.first));
  const lastDate = dayStart(toDay(range.last));
  const { results } = await db
    .prepare(
      `SELECT * FROM annotations WHERE ${VISIBLE} AND ((granularity = 'minute' AND datetime BETWEEN ? AND ?) OR (granularity = 'date' AND datetime BETWEEN ? AND ?)) ORDER BY datetime ASC, id DESC`,
    )
    .bind(viewer.email, range.first, range.last, firstDate, lastDate)
    .all<AnnotationRow>();
  return json(results.map((row) => annotationResponse(row, viewer)));
}

async function create(
  db: D1Database,
  params: Params,
  viewer: Viewer,
  now: number,
) {
  const note = validateNote(params.note);
  const type = validateType(params.type);
  const moment = validateMoment(params);
  const row = await db
    .prepare(
      "INSERT INTO annotations (note, type, datetime, granularity, owner_email, inserted_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING *",
    )
    .bind(
      note,
      type,
      moment.datetime,
      moment.granularity,
      viewer.email,
      now,
      now,
    )
    .first<AnnotationRow>();
  return json(annotationResponse(row as AnnotationRow, viewer));
}

async function update(
  db: D1Database,
  existing: AnnotationRow,
  params: Params,
  viewer: Viewer,
  now: number,
) {
  const next = { ...existing };
  if ("note" in params && params.note !== undefined)
    next.note = validateNote(params.note);
  if ("type" in params && params.type !== undefined)
    next.type = validateType(params.type);
  if ("granularity" in params && params.granularity !== undefined)
    Object.assign(next, validateMoment(params));
  const row = await db
    .prepare(
      "UPDATE annotations SET note = ?, type = ?, datetime = ?, granularity = ?, owner_email = ?, updated_at = ? WHERE id = ? RETURNING *",
    )
    .bind(
      next.note,
      next.type,
      next.datetime,
      next.granularity,
      viewer.email,
      now,
      existing.id,
    )
    .first<AnnotationRow>();
  return json(annotationResponse(row as AnnotationRow, viewer));
}

export async function handleAnnotationsApi(
  request: Request,
  db: D1Database,
  url: URL,
  path: string[],
  viewer: Viewer,
  statsStart: string | null,
  now: number,
): Promise<Response> {
  const [idParam] = path;
  try {
    if (!idParam) {
      if (request.method === "GET")
        return await list(db, url, viewer, statsStart, now);
      if (request.method !== "POST")
        return json({ error: "Not found" }, { status: 404 });
      const params = await readParams(request);
      if (!params) return json({ error: "Invalid request" }, { status: 400 });
      return await create(db, params, viewer, now);
    }
    const id = /^[1-9]\d*$/.test(idParam) ? Number(idParam) : null;
    const existing =
      id === null
        ? null
        : await db
            .prepare(`SELECT * FROM annotations WHERE id = ? AND ${VISIBLE}`)
            .bind(id, viewer.email)
            .first<AnnotationRow>();
    if (!existing)
      return json(
        { error: `Annotation not found with ID "${idParam}"` },
        { status: 404 },
      );
    if (request.method === "DELETE") {
      await db
        .prepare("DELETE FROM annotations WHERE id = ?")
        .bind(existing.id)
        .run();
      return json(annotationResponse(existing, viewer));
    }
    if (request.method === "PATCH") {
      const params = await readParams(request);
      if (!params) return json({ error: "Invalid request" }, { status: 400 });
      return await update(db, existing, params, viewer, now);
    }
    return json({ error: "Not found" }, { status: 404 });
  } catch (error) {
    if (error instanceof InvalidAnnotation || error instanceof QueryError)
      return json({ error: error.message }, { status: 400 });
    throw error;
  }
}

import { json } from "../http";
import type { Viewer } from "./identity";
import { buildQuery, type SiteData } from "./query/builder";
import { parseFilters } from "./query/filters";
import { DEFAULT_PAGINATION, defaultInclude } from "./query/parse";
import { QueryError } from "./query/types";
import {
  countSegments,
  deleteSegment,
  getSegment,
  insertSegment,
  listSegments,
  type SegmentRow,
  type SegmentType,
  segmentResponse,
  updateSegment,
} from "./segments-store";

const MAX_SEGMENTS = 500;
const MAX_SEGMENT_DATA_BYTES = 5 * 1024;

type Params = Record<string, unknown>;

class InvalidSegment extends Error {}

const byteLength = (value: string) => new TextEncoder().encode(value).length;

function validateName(value: unknown) {
  if (typeof value !== "string" || value === "")
    throw new InvalidSegment("name can't be blank");
  if (byteLength(value) > 255)
    throw new InvalidSegment("name should be at most 255 byte(s)");
  return value;
}

function validateType(value: unknown): SegmentType {
  if (value === undefined || value === null)
    throw new InvalidSegment("type can't be blank");
  if (value !== "personal" && value !== "site")
    throw new InvalidSegment("type is invalid");
  return value;
}

const isDashboardCompatible = (filter: unknown) =>
  Array.isArray(filter) &&
  ((filter.length === 3 && typeof filter[1] === "string") ||
    (filter.length === 2 && filter[0] === "has_not_done"));

async function validateSegmentData(
  value: unknown,
  site: SiteData,
  now: number,
) {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new InvalidSegment("segment_data can't be blank");
  const data = value as Record<string, unknown>;
  if (Object.keys(data).some((key) => key !== "filters" && key !== "labels"))
    throw new InvalidSegment(
      'segment_data must not contain any other property except "filters" and "labels"',
    );
  if (!Array.isArray(data.filters) || data.filters.length === 0)
    throw new InvalidSegment(
      'segment_data property "filters" must be an array with at least one member',
    );
  if (
    data.labels !== undefined &&
    data.labels !== null &&
    (typeof data.labels !== "object" || Array.isArray(data.labels))
  )
    throw new InvalidSegment(
      'segment_data property "labels" must be map or nil',
    );
  if (byteLength(JSON.stringify(data)) > MAX_SEGMENT_DATA_BYTES)
    throw new InvalidSegment(
      `segment_data should be at most ${MAX_SEGMENT_DATA_BYTES} byte(s)`,
    );
  try {
    await buildQuery(
      {
        inputDateRange: { kind: "last_n_days", n: 7 },
        relativeDate: null,
        metrics: ["visitors"],
        dimensions: [],
        filters: parseFilters(data.filters),
        orderBy: null,
        pagination: DEFAULT_PAGINATION,
        include: defaultInclude(),
      },
      site,
      now,
    );
  } catch (error) {
    if (error instanceof QueryError)
      throw new InvalidSegment(`segment_data ${error.message}`);
    throw error;
  }
  if (!data.filters.every(isDashboardCompatible))
    throw new InvalidSegment(
      "segment_data Invalid filters. Deep filters are not supported.",
    );
  return data;
}

const notFound = (id: string) =>
  json({ error: `Segment not found with ID "${id}"` }, { status: 404 });

const parseId = (value: string) =>
  /^[1-9]\d*$/.test(value) ? Number(value) : null;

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

async function create(
  db: D1Database,
  params: Params,
  viewer: Viewer,
  site: SiteData,
  now: number,
) {
  if ((await countSegments(db)) >= MAX_SEGMENTS)
    return json({ error: "Segment limit reached" }, { status: 403 });
  const name = validateName(params.name);
  const type = validateType(params.type);
  const segmentData = await validateSegmentData(params.segment_data, site, now);
  const row = await insertSegment(
    db,
    { name, type, segmentData, email: viewer.email },
    now,
  );
  return json(segmentResponse(row as SegmentRow, viewer));
}

async function update(
  db: D1Database,
  existing: SegmentRow,
  params: Params,
  viewer: Viewer,
  site: SiteData,
  now: number,
) {
  const next: SegmentRow = { ...existing };
  if ("name" in params) next.name = validateName(params.name);
  if ("type" in params) next.type = validateType(params.type);
  if ("segment_data" in params && params.segment_data !== null)
    next.segment_data = JSON.stringify(
      await validateSegmentData(params.segment_data, site, now),
    );
  const row = await updateSegment(db, next, viewer.email, now);
  return json(segmentResponse(row as SegmentRow, viewer));
}

export async function handleSegmentsApi(
  request: Request,
  db: D1Database,
  path: string[],
  viewer: Viewer,
  site: SiteData,
  now: number,
): Promise<Response> {
  const [idParam, extra] = path;
  try {
    if (!idParam) {
      if (request.method === "GET")
        return json(
          (await listSegments(db, viewer.email)).map((row) =>
            segmentResponse(row, viewer),
          ),
        );
      if (request.method !== "POST")
        return json({ error: "Not found" }, { status: 404 });
      const params = await readParams(request);
      if (!params) return json({ error: "Invalid request" }, { status: 400 });
      return await create(db, params, viewer, site, now);
    }

    const id = parseId(idParam);
    const existing =
      id === null ? null : await getSegment(db, id, viewer.email);
    if (!existing) return notFound(idParam);
    if (extra === "shared-links" && request.method === "GET") return json([]);
    if (request.method === "DELETE") {
      await deleteSegment(db, existing.id);
      return json(segmentResponse(existing, viewer));
    }
    if (request.method === "PATCH") {
      const params = await readParams(request);
      if (!params) return json({ error: "Invalid request" }, { status: 400 });
      return await update(db, existing, params, viewer, site, now);
    }
    return json({ error: "Not found" }, { status: 404 });
  } catch (error) {
    if (error instanceof InvalidSegment)
      return json({ error: error.message }, { status: 400 });
    throw error;
  }
}

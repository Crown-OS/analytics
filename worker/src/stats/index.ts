import type { Env } from "../env";
import { json } from "../http";
import { handleAnnotationsApi } from "./annotations-api";
import { cachedJson, cacheKey } from "./cache";
import { currentVisitors } from "./current-visitors";
import { exportCsvs } from "./export/export";
import { zip } from "./export/zip";
import type { Viewer } from "./identity";
import { legacyParams } from "./legacy-params";
import { buildQuery } from "./query/builder";
import { parseDashboardQuery } from "./query/parse";
import { toResponse } from "./query/result";
import { prepareQuery, runQuery } from "./query/runner";
import { QueryError } from "./query/types";
import { handleSegmentsApi } from "./segments-api";
import { loadSite, plausibleSite, type Site, siteData } from "./site";
import { filterSuggestions, propValueSuggestions } from "./suggestions";

const nowSeconds = () => Math.floor(Date.now() / 1000);

const segmentsOf = (pathname: string) =>
  pathname
    .replace(/\/+$/, "")
    .split("/")
    .filter(Boolean)
    .map((part) => decodeURIComponent(part));

const badRequest = (message: string) =>
  json({ error: message }, { status: 400 });
const notFound = () => json({ error: "Not found" }, { status: 404 });

async function readJson(
  request: Request,
): Promise<Record<string, unknown> | null> {
  try {
    const body: unknown = await request.json();
    return body && typeof body === "object" && !Array.isArray(body)
      ? (body as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

async function query(request: Request, env: Env, site: Site, now: number) {
  const body = await readJson(request);
  if (!body) return badRequest("Invalid request body");
  const built = await buildQuery(
    parseDashboardQuery(body),
    siteData(env.DB, site, null),
    now,
  );
  if (built.include.time_labels) built.include.time_label_result_indices = true;
  const { key, ttl } = cacheKey(
    "query",
    built,
    body,
    { goals: site.goals, imported: site.imported },
    now,
  );
  return cachedJson(key, ttl, async () =>
    toResponse(await runQuery(env.DB, built), site.domain),
  );
}

async function exportZip(request: Request, env: Env, site: Site, now: number) {
  const body = await readJson(request);
  if (!body) return badRequest("Invalid request body");
  const files = await exportCsvs(
    env.DB,
    body,
    siteData(env.DB, site, null),
    now,
  );
  return new Response(zip(files), {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": 'attachment; filename="export.zip"',
    },
  });
}

async function legacyQuery(env: Env, site: Site, url: URL, now: number) {
  const built = await buildQuery(
    legacyParams(url.searchParams),
    siteData(env.DB, site, null),
    now,
  );
  return prepareQuery(env.DB, built);
}

async function suggestions(
  env: Env,
  site: Site,
  url: URL,
  path: string[],
  now: number,
) {
  const search = url.searchParams.get("q");
  if (path[0] === "custom-prop-values" && path[1]) {
    const q = await legacyQuery(env, site, url, now);
    return json(await propValueSuggestions(env.DB, q, path[1], search ?? ""));
  }
  const filterName = path[0];
  if (!filterName) return notFound();
  if (search === null)
    return json({ error: "Search parameter 'q' is required" }, { status: 400 });
  const q = await legacyQuery(env, site, url, now);
  const context = {
    goals: site.goals.map((g) => g.displayName),
    allowedProps: site.allowedProps,
  };
  return json(await filterSuggestions(env.DB, q, filterName, search, context));
}

async function routeStats(request: Request, env: Env, url: URL) {
  const [, , domain, action, ...rest] = segmentsOf(url.pathname);
  if (domain !== env.SITE_DOMAIN || !action) return notFound();
  const now = nowSeconds();
  const site = await loadSite(env.DB, domain);
  const method = request.method;
  if (action === "query" && method === "POST")
    return query(request, env, site, now);
  if (action === "export" && method === "POST")
    return exportZip(request, env, site, now);
  if (action === "current-visitors" && method === "GET")
    return json(await currentVisitors(env.DB, now));
  if (action === "suggestions" && method === "GET")
    return suggestions(env, site, url, rest, now);
  if (action === "google-search-terms" && method === "GET")
    return json(
      { error_code: "not_configured", is_admin: true },
      { status: 422 },
    );
  return notFound();
}

export async function handleStatsApi(
  request: Request,
  env: Env,
  url: URL,
): Promise<Response> {
  try {
    return await routeStats(request, env, url);
  } catch (error) {
    if (error instanceof QueryError) return badRequest(error.message);
    throw error;
  }
}

const SITE_SCOPED = new Set(["segments", "annotations"]);

export const isSiteApi = (pathname: string) => {
  const [, second, third] = segmentsOf(pathname);
  return (
    pathname.replace(/\/+$/, "") === "/api/site" ||
    (second !== undefined && SITE_SCOPED.has(third ?? ""))
  );
};

export async function handleSiteApi(
  request: Request,
  env: Env,
  url: URL,
  viewer: Viewer,
): Promise<Response> {
  const now = nowSeconds();
  const site = await loadSite(env.DB, env.SITE_DOMAIN);
  if (url.pathname.replace(/\/+$/, "") === "/api/site")
    return request.method === "GET"
      ? json(plausibleSite(site, now))
      : notFound();
  const [, domain, resource, ...rest] = segmentsOf(url.pathname);
  if (domain !== env.SITE_DOMAIN) return notFound();
  if (resource === "segments")
    return handleSegmentsApi(
      request,
      env.DB,
      rest,
      viewer,
      siteData(env.DB, site, viewer.email),
      now,
    );
  return handleAnnotationsApi(
    request,
    env.DB,
    url,
    rest,
    viewer,
    site.statsStart,
    now,
  );
}

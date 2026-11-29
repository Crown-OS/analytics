import { isUnauthorized, redirectToLogin } from "../auth/login-redirect";
import type { DashboardState } from "./dashboard-state";
import type { PlausibleSite } from "./site-context";
import type { CsvExportRequestBody } from "./stats/csv-export/csv-export-body";
import type { MainGraphResponse } from "./stats/graph/fetch-main-graph";
import type { Metric } from "./stats/metrics";
import type { StatsQuery } from "./stats-query";
import { formatISO } from "./util/date";
import { serializeApiFilters } from "./util/filters";
import * as url from "./util/url";

let abortController = new AbortController();

export type RevenueMetricValue = {
  short: string;
  value: number;
  long: string;
  currency: string;
};

export type MetricValue = null | number | RevenueMetricValue;

export type QueryResultQuery = {
  metrics: Metric[];
  dimensions: string[];
  date_range: [string, string];
  comparison_date_range?: [string, string] | null;
};

export type QueryResultMeta = {
  metric_warnings?: Record<string, Record<string, string>>;
  imports_included?: boolean;
  imports_skip_reason?: string;
};

export type QueryResultRow = {
  metrics: Array<MetricValue>;
  dimensions: Array<string>;
  comparison?: { metrics: Array<number>; change: Array<number> };
};

// Added client-side in the queryFn before storing to TanStack cache.
// Needed to make sure that the time/metric labels we're constructing
// in stats reports are in sync with the dashboardState that was used
// to make that query. Otherwise, relying on current dashboardState
// while rendering previous (placeholder) data, it'd be out of sync.
export type ExtraContext = {
  isRealtime: boolean;
  hasConversionGoalFilter: boolean;
};

export type QueryApiResponse = {
  query: QueryResultQuery;
  meta: QueryResultMeta;
  results: QueryResultRow[];
  extraContext: ExtraContext;
};

export class ApiError extends Error {
  payload: unknown;
  status: number;
  constructor(message: string, payload: unknown, status: number) {
    super(message);
    this.name = "ApiError";
    this.payload = payload;
    this.status = status;
  }
}

function serializeUrlParams(params: Record<string, string | boolean | number>) {
  const str: string[] = [];
  for (const p in params)
    if (Object.hasOwn(params, p)) {
      str.push(`${encodeURIComponent(p)}=${encodeURIComponent(params[p])}`);
    }
  return str.join("&");
}

export function cancelAll() {
  abortController.abort();
  abortController = new AbortController();
}

export function dashboardStateToSearchParams(
  dashboardState: DashboardState,
  extraQuery: unknown[] = [],
): string {
  return serializeUrlParams(dashboardStateToParams(dashboardState, extraQuery));
}

export function dashboardStateToParams(
  dashboardState: DashboardState,
  extraQuery: unknown[] = [],
): Record<string, string> {
  const queryObj: Record<string, string> = {};
  if (dashboardState.period) {
    queryObj.period = dashboardState.period;
  }
  if (dashboardState.date) {
    queryObj.date = formatISO(dashboardState.date);
  }
  if (dashboardState.from) {
    queryObj.from = formatISO(dashboardState.from);
  }
  if (dashboardState.to) {
    queryObj.to = formatISO(dashboardState.to);
  }
  if (dashboardState.filters) {
    queryObj.filters = serializeApiFilters(dashboardState.filters);
  }
  if (dashboardState.with_imported) {
    queryObj.with_imported = String(dashboardState.with_imported);
  }

  if (dashboardState.comparison) {
    queryObj.comparison = dashboardState.comparison;
    if (dashboardState.compare_from) {
      queryObj.compare_from = formatISO(dashboardState.compare_from);
    }
    if (dashboardState.compare_to) {
      queryObj.compare_to = formatISO(dashboardState.compare_to);
    }
    queryObj.match_day_of_week = String(dashboardState.match_day_of_week);
  }

  Object.assign(queryObj, ...extraQuery);

  return queryObj;
}

async function readErrorPayload(
  response: Response,
): Promise<{ error?: string }> {
  try {
    return await response.json();
  } catch {
    return { error: response.statusText };
  }
}

async function throwApiErrorIfNotOk(response: Response) {
  if (isUnauthorized(response)) {
    redirectToLogin();
  }
  if (!response.ok) {
    const payload = await readErrorPayload(response);
    throw new ApiError(
      payload.error ?? response.statusText,
      payload,
      response.status,
    );
  }
}

async function handleApiResponse(response: Response) {
  await throwApiErrorIfNotOk(response);
  return response.json();
}

const JSON_HEADERS = {
  "Content-Type": "application/json",
  Accept: "application/json",
};

export async function stats<
  TResponse extends QueryApiResponse | MainGraphResponse,
>(site: PlausibleSite, statsQuery: StatsQuery) {
  const response = await fetch(url.apiPath(site, "/query"), {
    method: "POST",
    signal: abortController.signal,
    headers: JSON_HEADERS,
    body: JSON.stringify(statsQuery),
  });

  return (await handleApiResponse(response)) as TResponse;
}

export async function csvExport(
  site: PlausibleSite,
  body: CsvExportRequestBody,
): Promise<Blob> {
  const response = await fetch(url.apiPath(site, "/export"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  await throwApiErrorIfNotOk(response);
  return response.blob();
}

export async function get(
  url: string,
  dashboardState?: DashboardState,
  ...extraQueryParams: unknown[]
) {
  const queryString = dashboardState
    ? dashboardStateToSearchParams(dashboardState, [...extraQueryParams])
    : "";

  const response = await fetch(queryString ? `${url}?${queryString}` : url, {
    signal: abortController.signal,
    headers: { Accept: "application/json" },
  });

  return handleApiResponse(response);
}

export const mutation = async <
  TBody extends Record<string, unknown> = Record<string, unknown>,
>(
  url: string,
  options:
    | { body: TBody; method: "PATCH" | "PUT" | "POST" }
    | { method: "DELETE" },
) => {
  const response = await fetch(url, {
    method: options.method,
    headers:
      options.method === "DELETE"
        ? { Accept: "application/json" }
        : JSON_HEADERS,
    body:
      options.method === "DELETE" ? undefined : JSON.stringify(options.body),
    signal: abortController.signal,
  });
  return handleApiResponse(response);
};

import { decodeQuery, decodeSafe, sanitizeHostname } from "./url";

const MAX_URL_SIZE = 2000;
const MAX_PROPS = 30;
const MAX_PROP_KEY_BYTES = 300;
const MAX_PROP_VALUE_BYTES = 2000;
const MAX_EVENT_NAME = 120;
const TOO_LARGE_ENGAGEMENT_TIME = 30 * 24 * 60 * 60 * 1000;
export const MISSING_SCROLL_DEPTH = 255;

const SYSTEM_EVENTS = new Set([
  "pageview",
  "engagement",
  "Outbound Link: Click",
  "Cloaked Link: Click",
  "File Download",
  "404",
  "WP Form Completions",
  "Form: Submission",
]);
const PATH_PROP_EVENTS = new Set([
  "404",
  "WP Form Completions",
  "Form: Submission",
]);

export type IngestRequest = {
  eventName: string;
  url: URL;
  hostname: string;
  pathname: string;
  referrer: string | null;
  domains: string[];
  props: Record<string, string>;
  scrollDepth: number;
  engagementTime: number;
  interactive: boolean;
  queryParams: Record<string, string>;
  screenWidth: number | null;
};

export type ValidationErrors = Record<string, string[]>;

export type ParseResult =
  | { ok: true; request: IngestRequest }
  | { ok: false; errors: ValidationErrors };

type Body = Record<string, unknown>;

const byteLength = (value: string) => new TextEncoder().encode(value).length;

export function parseBody(text: string): Body | null {
  try {
    const parsed: unknown = JSON.parse(text);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Body)
      : null;
  } catch {
    return null;
  }
}

function parseUrl(body: Body, errors: ValidationErrors): URL | null {
  const raw = body.u ?? body.url;
  if (raw === undefined || raw === null) {
    errors.url = ["is required"];
    return null;
  }
  if (typeof raw !== "string" || raw.length > MAX_URL_SIZE) {
    errors.url = ["must be a valid url"];
    return null;
  }
  try {
    const url = new URL(raw);
    if (url.protocol === "data:") {
      errors.url = ["scheme is not allowed"];
      return null;
    }
    return url;
  } catch {
    errors.url = ["must be a valid url"];
    return null;
  }
}

function parseEventName(body: Body, errors: ValidationErrors) {
  const raw = body.n ?? body.name;
  const name =
    typeof raw === "string" ? raw : Number.isInteger(raw) ? String(raw) : null;
  if (raw !== undefined && raw !== null && name === null) {
    errors.event_name = ["is invalid"];
    return null;
  }
  if (!name) {
    errors.event_name = ["can't be blank"];
    return null;
  }
  if (name.length > MAX_EVENT_NAME) {
    errors.event_name = [`should be at most ${MAX_EVENT_NAME} character(s)`];
    return null;
  }
  return name;
}

function pathnameOf(url: URL, hashMode: unknown) {
  const pathname = decodeSafe(url.pathname || "/").trimEnd();
  if (hashMode === 1 && url.hash.length > 1)
    return `${pathname}#${decodeSafe(url.hash.slice(1))}`;
  return pathname;
}

function parseDomains(body: Body, url: URL | null, errors: ValidationErrors) {
  const raw = body.d ?? body.domain;
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (trimmed === "") {
      errors.domain = ["can't be blank"];
      return [];
    }
    return trimmed.split(",").map(sanitizeHostname);
  }
  if (url?.hostname) return [sanitizeHostname(url.hostname)];
  errors.domain = ["can't be blank"];
  return [];
}

function decodeProps(raw: unknown): Record<string, unknown> {
  if (typeof raw === "string") {
    try {
      const parsed: unknown = JSON.parse(raw);
      return parsed && typeof parsed === "object" && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : {};
    } catch {
      return {};
    }
  }
  return raw && typeof raw === "object" && !Array.isArray(raw)
    ? (raw as Record<string, unknown>)
    : {};
}

const isScalar = (value: unknown) =>
  value !== null && value !== undefined && typeof value !== "object";

function parseProps(
  body: Body,
  eventName: string | null,
  pathname: string,
  errors: ValidationErrors,
) {
  const decoded = decodeProps(body.m ?? body.meta ?? body.p ?? body.props);
  const kept: [string, string][] = [];
  for (const [key, value] of Object.entries(decoded)) {
    if (!isScalar(value)) continue;
    const text = String(value);
    if (key.trimStart() === "" || text.trimStart() === "") continue;
    if (key.includes('"') || key.includes("\\")) continue;
    kept.unshift([key, text]);
  }
  if (
    eventName &&
    PATH_PROP_EVENTS.has(eventName) &&
    !kept.some(([k]) => k === "path")
  )
    kept.unshift(["path", pathname]);

  const props: Record<string, string> = {};
  for (const [key, value] of kept.slice(0, MAX_PROPS)) {
    if (
      byteLength(key) > MAX_PROP_KEY_BYTES ||
      byteLength(value) > MAX_PROP_VALUE_BYTES
    ) {
      errors.props = [
        `keys should have at most ${MAX_PROP_KEY_BYTES} bytes and values ${MAX_PROP_VALUE_BYTES} bytes`,
      ];
      break;
    }
    props[key] = value;
  }
  return props;
}

const toInteger = (value: unknown) => {
  if (typeof value === "number") return Number.isInteger(value) ? value : null;
  if (typeof value === "string" && /^-?\d+$/.test(value)) return Number(value);
  return null;
};

export function parseScrollDepth(value: unknown) {
  const sd = toInteger(value);
  if (sd === null || sd < 0) return MISSING_SCROLL_DEPTH;
  return Math.min(sd, 100);
}

export function parseEngagementTime(value: unknown) {
  const et = toInteger(value);
  return et !== null && et >= 0 && et < TOO_LARGE_ENGAGEMENT_TIME ? et : 0;
}

function parseReferrer(body: Body) {
  const raw = body.r ?? body.referrer;
  return typeof raw === "string" ? raw.slice(0, MAX_URL_SIZE) : null;
}

export function buildRequest(body: Body): ParseResult {
  const errors: ValidationErrors = {};
  const url = parseUrl(body, errors);
  const eventName = parseEventName(body, errors);
  const pathname = url ? pathnameOf(url, body.h ?? body.hashMode) : "/";
  const domains = parseDomains(body, url, errors);
  const props = parseProps(body, eventName, pathname, errors);

  let scrollDepth = MISSING_SCROLL_DEPTH;
  let engagementTime = 0;
  if (eventName === "engagement") {
    scrollDepth = parseScrollDepth(body.sd);
    engagementTime = parseEngagementTime(body.e);
    if (scrollDepth === MISSING_SCROLL_DEPTH && engagementTime === 0)
      errors.event_name = [
        "engagement event requires a valid integer value for at least one of 'sd' or 'e' fields",
      ];
  }

  if (!url || !eventName || Object.keys(errors).length > 0)
    return { ok: false, errors };

  const interactiveFlag = body.i ?? body.interactive;
  const width = toInteger(body.w);
  return {
    ok: true,
    request: {
      eventName,
      url,
      hostname: url.hostname ? sanitizeHostname(url.hostname) : "(none)",
      pathname,
      referrer: parseReferrer(body),
      domains,
      props,
      scrollDepth,
      engagementTime,
      interactive: SYSTEM_EVENTS.has(eventName) || interactiveFlag !== false,
      queryParams: decodeQuery(url.search),
      screenWidth: width !== null && width > 0 ? width : null,
    },
  };
}

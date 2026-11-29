import type { Query } from "./query/types";

const LONG_TTL = 24 * 3600;
const SHORT_TTL = 60;
const SETTLED_AFTER = 3600;
const CACHE_VERSION = 2;

const encoder = new TextEncoder();

async function cacheUrl(key: unknown) {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    encoder.encode(JSON.stringify(key)),
  );
  const hex = Array.from(new Uint8Array(digest), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
  return `https://stats-cache.crownos.internal/${hex}`;
}

export function ttlFor(query: Query, now: number) {
  const latest = Math.max(query.range.last, query.comparisonRange?.last ?? 0);
  return latest < now - SETTLED_AFTER ? LONG_TTL : SHORT_TTL;
}

export function cacheKey(
  scope: string,
  query: Query,
  input: unknown,
  extra: unknown,
  now: number,
) {
  const ttl = ttlFor(query, now);
  return {
    ttl,
    key: {
      version: CACHE_VERSION,
      scope,
      input,
      filters: query.filters,
      extra,
      day: Math.floor(now / 86400),
      bucket: ttl === SHORT_TTL ? Math.floor(now / SHORT_TTL) : null,
    },
  };
}

const defaultCache = () =>
  typeof caches === "undefined"
    ? null
    : (caches as unknown as { default: Cache }).default;

export async function cachedJson(
  key: unknown,
  ttl: number,
  compute: () => Promise<unknown>,
  ctx?: { waitUntil(promise: Promise<unknown>): void },
): Promise<Response> {
  const cache = defaultCache();
  const request = cache ? new Request(await cacheUrl(key)) : null;
  if (cache && request) {
    const hit = await cache.match(request);
    if (hit)
      return new Response(hit.body, {
        headers: { "Content-Type": "application/json" },
      });
  }
  const body = JSON.stringify(await compute());
  if (cache && request) {
    const stored = new Response(body, {
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": `max-age=${ttl}`,
      },
    });
    const put = cache.put(request, stored);
    if (ctx) ctx.waitUntil(put);
    else await put;
  }
  return new Response(body, {
    headers: { "Content-Type": "application/json" },
  });
}

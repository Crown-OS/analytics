import { PLACEHOLDERS } from "./data/placeholders";
import { faviconHost } from "./domains";

const SOURCES_PREFIX = "/favicon/sources/";
const PLACEHOLDERS_PREFIX = "/favicon/placeholders/";
const ICON_SERVICE = "https://icons.duckduckgo.com/ip3/";
const DDG_BROKEN_ICON = [137, 80, 78, 71, 13, 10, 26, 10];
const CACHE_SECONDS = 2_592_000;
const FORWARDED_HEADERS = ["content-type", "cache-control", "expires"];

export const isFaviconPath = (pathname: string) =>
  pathname.startsWith(SOURCES_PREFIX) ||
  pathname.startsWith(PLACEHOLDERS_PREFIX);

function placeholder(name: string | null, uiMode: string | null) {
  const dark = uiMode === "dark";
  const svg =
    name === "site"
      ? dark
        ? PLACEHOLDERS.siteDark
        : PLACEHOLDERS.site
      : dark
        ? PLACEHOLDERS.sourceDark
        : PLACEHOLDERS.source;
  return new Response(svg, {
    headers: {
      "Content-Type": "image/svg+xml",
      "Cache-Control": `public, max-age=${CACHE_SECONDS}`,
    },
  });
}

const isBrokenIcon = (body: Uint8Array) =>
  body.length === DDG_BROKEN_ICON.length &&
  DDG_BROKEN_ICON.every((byte, index) => body[index] === byte);

const startsWithSvg = (body: Uint8Array) =>
  new TextDecoder().decode(body.slice(0, 4)) === "<svg";

async function fetchIcon(host: string) {
  const response = await fetch(
    `${ICON_SERVICE}${encodeURIComponent(host)}.ico`,
    {
      cf: { cacheTtl: CACHE_SECONDS, cacheEverything: true },
    },
  );
  if (!response.ok) return null;
  const body = new Uint8Array(await response.arrayBuffer());
  if (isBrokenIcon(body)) return null;
  const headers = new Headers();
  for (const name of FORWARDED_HEADERS) {
    const value = response.headers.get(name);
    if (value) headers.set(name, value);
  }
  if (startsWithSvg(body)) headers.set("content-type", "image/svg+xml");
  headers.set("content-security-policy", "script-src 'none'");
  headers.set("content-disposition", "attachment");
  return new Response(body, { headers });
}

export async function handleFavicon(url: URL) {
  const uiMode = url.searchParams.get("ui-mode");
  if (url.pathname.startsWith(PLACEHOLDERS_PREFIX))
    return placeholder(url.pathname.slice(PLACEHOLDERS_PREFIX.length), uiMode);
  const source = decodeURIComponent(url.pathname.slice(SOURCES_PREFIX.length));
  const icon = await fetchIcon(faviconHost(source)).catch(() => null);
  return icon ?? placeholder(url.searchParams.get("placeholder"), uiMode);
}

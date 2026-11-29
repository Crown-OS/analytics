import { ingest } from "../../src/ingest/pipeline";
import { buildRequest } from "../../src/ingest/request";

export const SITE = "crownos.org";

export const UA = {
  chromeLinux:
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  firefoxWindows:
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0",
  safariIphone:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1",
  bot: "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
};

export type Hit = {
  at: number;
  name?: string;
  path?: string;
  query?: string;
  referrer?: string | null;
  props?: Record<string, unknown>;
  ua?: string;
  ip?: string;
  country?: string;
  region?: string;
  regionName?: string;
  city?: string;
  sd?: number;
  e?: number;
  interactive?: boolean;
};

export async function track(db: D1Database, hit: Hit) {
  const body: Record<string, unknown> = {
    n: hit.name ?? "pageview",
    u: `https://crownos.org${hit.path ?? "/"}${hit.query ?? ""}`,
    d: SITE,
    r: hit.referrer ?? null,
  };
  if (hit.props) body.p = hit.props;
  if (hit.sd !== undefined) body.sd = hit.sd;
  if (hit.e !== undefined) body.e = hit.e;
  if (hit.interactive === false) body.i = false;
  const parsed = buildRequest(body);
  if (!parsed.ok) throw new Error(JSON.stringify(parsed.errors));
  const headers = new Headers();
  if (hit.country) headers.set("x-analytics-country", hit.country);
  if (hit.region) headers.set("x-analytics-region", hit.region);
  if (hit.regionName) headers.set("x-analytics-region-name", hit.regionName);
  if (hit.city) headers.set("x-analytics-city", hit.city);
  return ingest(
    db,
    SITE,
    parsed.request,
    {
      ip: hit.ip ?? "203.0.113.1",
      userAgent: hit.ua ?? UA.chromeLinux,
      geo: new Request("https://x", { headers }),
    },
    hit.at,
  );
}

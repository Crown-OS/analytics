import { channelFor, clickIdParam, inferMedium } from "./acquisition";
import { locate } from "./geo";
import type { IngestRequest } from "./request";
import {
  recordEngagement,
  recordEvent,
  type StoredEvent,
} from "./session-store";
import {
  formatReferrer,
  referrerSpamHost,
  resolveSource,
  taggedSource,
} from "./source";
import { isSpamReferrer } from "./spam";
import { isBot, parseUserAgent, screenSizeFromWidth } from "./user-agent";
import type { VisitAttributes } from "./visit-attributes";
import { loadSalts, visitorId } from "./visitor";

export type DropReason = "not_found" | "spam_referrer" | "bot";

export type Client = { ip: string; userAgent: string; geo: Request };

export type IngestOutcome =
  | { dropped: DropReason }
  | { dropped: null; saltsRotated: boolean };

function visitAttributes(
  request: IngestRequest,
  client: Client,
): VisitAttributes {
  const params = request.queryParams;
  const context = {
    referrer: request.referrer,
    pageHostname: request.url.hostname,
    queryParams: params,
  };
  const source = resolveSource(context);
  const clickId = clickIdParam(params);
  const utmMedium = inferMedium(params.utm_medium ?? null, source, clickId);
  const utmSource = taggedSource(params);
  const ua = parseUserAgent(client.userAgent);
  const location = locate(client.geo);
  const device =
    ua.device ??
    (request.screenWidth ? screenSizeFromWidth(request.screenWidth) : "");
  return {
    source: source ?? "",
    referrer: formatReferrer(context) ?? "",
    channel: channelFor({
      source,
      utmMedium,
      utmCampaign: params.utm_campaign ?? null,
      utmSource,
      clickIdParam: clickId,
    }),
    utm_medium: utmMedium ?? "",
    utm_source: utmSource ?? "",
    utm_campaign: params.utm_campaign ?? "",
    utm_content: params.utm_content ?? "",
    utm_term: params.utm_term ?? "",
    country: location.country,
    country_name: location.countryName,
    region: location.region,
    region_name: location.regionName,
    city: location.city,
    city_name: location.cityName,
    device,
    browser: ua.browser,
    browser_version: ua.browserVersion,
    os: ua.os,
    os_version: ua.osVersion,
  };
}

export async function ingest(
  db: D1Database,
  siteDomain: string,
  request: IngestRequest,
  client: Client,
  now: number,
): Promise<IngestOutcome> {
  if (!request.domains.includes(siteDomain)) return { dropped: "not_found" };
  if (isSpamReferrer(referrerSpamHost(request.referrer)))
    return { dropped: "spam_referrer" };
  if (isBot(client.userAgent)) return { dropped: "bot" };

  const { salts, rotated } = await loadSalts(db, now);
  const identity = {
    userAgent: client.userAgent,
    ip: client.ip,
    domain: siteDomain,
    hostname: request.hostname,
  };
  const [userId, previousUserId] = await Promise.all([
    visitorId(salts.current, identity),
    salts.previous
      ? visitorId(salts.previous, identity)
      : Promise.resolve(null),
  ]);

  const event: StoredEvent = {
    timestamp: now,
    name: request.eventName,
    pathname: request.pathname,
    hostname: request.hostname,
    props: request.props,
    interactive: request.interactive,
    scrollDepth: request.scrollDepth,
    engagementTime: request.engagementTime,
    userId,
    previousUserId,
    visit:
      request.eventName === "engagement"
        ? emptyVisit()
        : visitAttributes(request, client),
  };
  await (event.name === "engagement"
    ? recordEngagement(db, event)
    : recordEvent(db, event));
  return { dropped: null, saltsRotated: rotated };
}

function emptyVisit(): VisitAttributes {
  return {
    source: "",
    referrer: "",
    channel: "",
    utm_medium: "",
    utm_source: "",
    utm_campaign: "",
    utm_content: "",
    utm_term: "",
    country: "",
    country_name: "",
    region: "",
    region_name: "",
    city: 0,
    city_name: "",
    device: "",
    browser: "",
    browser_version: "",
    os: "",
    os_version: "",
  };
}

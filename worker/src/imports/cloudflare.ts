import { channelFor } from "../ingest/acquisition";
import { countryName, normalizeCountry } from "../ingest/geo";
import { formatReferrer, resolveSource } from "../ingest/source";
import { decodeSafe, sanitizeHostname } from "../ingest/url";

export const CLOUDFLARE_SOURCE = "cloudflare";

export type CloudflareRow = {
  count: number;
  sum: { visits: number };
  dimensions: {
    date: string;
    requestPath: string;
    refererHost: string;
    countryName: string;
    userAgentBrowser: string;
    userAgentOS: string;
    deviceType: string;
  };
};

export type ImportedRow = {
  dimset: string;
  day: string;
  v0: string;
  v1: string;
  v2: string;
  visitors: number;
  visits: number;
  pageviews: number;
  events: number;
};

const BROWSERS: Record<string, string> = {
  Chrome: "Chrome",
  ChromeMobile: "Chrome",
  ChromeMobileIOS: "Chrome",
  Chromium: "Chromium",
  Firefox: "Firefox",
  FirefoxMobile: "Firefox",
  FirefoxIOS: "Firefox",
  Edge: "Microsoft Edge",
  EdgeMobile: "Microsoft Edge",
  Safari: "Safari",
  MobileSafari: "Safari",
  SamsungInternet: "Samsung Browser",
  Opera: "Opera",
  OperaMobile: "Opera",
  OperaMini: "Opera",
  YandexBrowser: "Yandex Browser",
  UCBrowser: "UC Browser",
  Vivaldi: "Vivaldi",
  DuckDuckGo: "DuckDuckGo Privacy Browser",
  ChromeMobileWebview: "Mobile App",
  AndroidWebview: "Mobile App",
  FacebookApp: "Mobile App",
  Instagram: "Mobile App",
  Unknown: "",
};

const OPERATING_SYSTEMS: Record<string, string> = {
  Windows: "Windows",
  WindowsPhone: "Windows Phone",
  MacOSX: "Mac",
  MacOS: "Mac",
  iOS: "iOS",
  iPadOS: "iPadOS",
  Android: "Android",
  Linux: "GNU/Linux",
  Ubuntu: "Ubuntu",
  Fedora: "Fedora",
  ChromeOS: "Chrome OS",
  FreeBSD: "FreeBSD",
  Unknown: "",
};

const DEVICES: Record<string, string> = {
  desktop: "Desktop",
  mobile: "Mobile",
  tablet: "Tablet",
};

const AUTOMATION =
  /headless|bot|crawl|spider|slurp|phantom|selenium|puppeteer|playwright|lighthouse|automation/i;

export const browserName = (value: string) => BROWSERS[value] ?? value;
export const osName = (value: string) => OPERATING_SYSTEMS[value] ?? value;
export const deviceName = (value: string) => DEVICES[value.toLowerCase()] ?? "";

export const isAutomation = (row: CloudflareRow) =>
  AUTOMATION.test(row.dimensions.userAgentBrowser) ||
  AUTOMATION.test(row.dimensions.userAgentOS);

export type Acquisition = { source: string; referrer: string; channel: string };

export function acquisition(
  refererHost: string,
  siteHost: string,
): Acquisition {
  const host = sanitizeHostname(refererHost.toLowerCase());
  const internal = host === siteHost || host.endsWith(`.${siteHost}`);
  const context = {
    referrer: host && !internal ? `https://${host}/` : null,
    pageHostname: siteHost,
    queryParams: {},
  };
  const source = resolveSource(context);
  return {
    source: source ?? "",
    referrer: formatReferrer(context) ?? "",
    channel: channelFor({
      source,
      utmMedium: null,
      utmCampaign: null,
      utmSource: null,
      clickIdParam: null,
    }),
  };
}

const pagePath = (path: string) => decodeSafe(path || "/").trimEnd() || "/";

type Key = [dimset: string, v0?: string, v1?: string];

function keysFor(row: CloudflareRow, siteHost: string) {
  const d = row.dimensions;
  const { source, referrer, channel } = acquisition(d.refererHost, siteHost);
  const country = normalizeCountry(d.countryName);
  const path = pagePath(d.requestPath);
  const sessions: Key[] = [
    ["s:visit:source", source],
    ["s:visit:referrer", referrer],
    ["s:visit:channel", channel],
    ["s:visit:entry_page", path],
    ["s:visit:country", country, countryName(country)],
    ["s:visit:browser", browserName(d.userAgentBrowser)],
    ["s:visit:os", osName(d.userAgentOS)],
    ["s:visit:device", deviceName(d.deviceType)],
  ];
  return { sessions, page: path };
}

export type ImportResult = {
  rows: ImportedRow[];
  pageviews: number;
  visits: number;
  days: number;
  excludedPageviews: number;
};

export function toImportedRows(
  source: CloudflareRow[],
  siteHost: string,
): ImportResult {
  const totals = new Map<string, ImportedRow>();
  let excludedPageviews = 0;
  const add = (
    dimset: string,
    day: string,
    v0: string,
    v1: string,
    metrics: Omit<ImportedRow, "dimset" | "day" | "v0" | "v1" | "v2">,
  ) => {
    const key = JSON.stringify([dimset, day, v0, v1]);
    const row = totals.get(key) ?? {
      dimset,
      day,
      v0,
      v1,
      v2: "",
      visitors: 0,
      visits: 0,
      pageviews: 0,
      events: 0,
    };
    row.visitors += metrics.visitors;
    row.visits += metrics.visits;
    row.pageviews += metrics.pageviews;
    row.events += metrics.events;
    totals.set(key, row);
  };

  for (const row of source) {
    if (isAutomation(row)) {
      excludedPageviews += row.count;
      continue;
    }
    const day = row.dimensions.date;
    const visits = row.sum.visits;
    const pageviews = row.count;
    const visitMetrics = {
      visitors: visits,
      visits,
      pageviews,
      events: pageviews,
    };
    const { sessions, page } = keysFor(row, siteHost);
    add("s:", day, "", "", visitMetrics);
    add("e:", day, "", "", visitMetrics);
    add("e:event:page", day, page, "", {
      visitors: pageviews,
      visits,
      pageviews,
      events: pageviews,
    });
    for (const [dimset, v0 = "", v1 = ""] of sessions)
      if (visits > 0) add(dimset, day, v0, v1, visitMetrics);
  }

  const rows = [...totals.values()].sort((a, b) =>
    `${a.dimset}|${a.day}|${a.v0}`.localeCompare(
      `${b.dimset}|${b.day}|${b.v0}`,
    ),
  );
  const daily = rows.filter((row) => row.dimset === "e:");
  return {
    rows,
    pageviews: daily.reduce((sum, row) => sum + row.pageviews, 0),
    visits: daily.reduce((sum, row) => sum + row.visits, 0),
    days: daily.length,
    excludedPageviews,
  };
}

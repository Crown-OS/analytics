import { CUSTOM_SOURCES } from "./data/custom-sources";
import { REFERERS } from "./data/referers";
import { parseUrlSafe, sanitizeHostname } from "./url";

const CUSTOM_SOURCE_SUFFIXES: [string, string][] = [
  ["officeapps.live.com", "Microsoft 365"],
  ["wikipedia.org", "Wikipedia"],
];

const VALID_REFERRER_SCHEMES = new Set(["http:", "https:", "android-app:"]);

let lookupCache: Map<string, string> | null = null;

function sourceLookup() {
  if (lookupCache) return lookupCache;
  const lookup = new Map<string, string>();
  for (const name of Object.values(REFERERS))
    lookup.set(name.toLowerCase(), name);
  for (const [key, value] of Object.entries(CUSTOM_SOURCES)) {
    lookup.set(key, value);
    lookup.set(value.toLowerCase(), value);
  }
  lookupCache = lookup;
  return lookup;
}

export const fromCustomSources = (key: string) =>
  sourceLookup().get(key) ?? null;

const PAID_SOURCES = new Set([
  "adwords",
  ...Object.keys(CUSTOM_SOURCES).filter(
    (key) => key.endsWith("ads") || key.endsWith("ad"),
  ),
]);

export const isPaidSource = (source: string) => PAID_SOURCES.has(source);

const canonical = (source: string) =>
  fromCustomSources(source.toLowerCase()) ?? source;

export type ReferralContext = {
  referrer: string | null;
  pageHostname: string;
  queryParams: Record<string, string>;
};

export const taggedSource = (params: Record<string, string>) =>
  params.utm_source || params.source || params.ref || null;

function referrerHost(url: URL) {
  const host = sanitizeHostname(url.hostname);
  return url.protocol === "android-app:" ? `android-app://${host}` : host;
}

function validReferrer(context: ReferralContext) {
  if (!context.referrer) return null;
  const url = parseUrlSafe(context.referrer);
  if (!url || !VALID_REFERRER_SCHEMES.has(url.protocol) || !url.hostname)
    return null;
  if (url.hostname === "localhost") return null;
  if (sanitizeHostname(url.hostname) === sanitizeHostname(context.pageHostname))
    return null;
  return url;
}

function fromSuffix(host: string) {
  for (const [suffix, name] of CUSTOM_SOURCE_SUFFIXES)
    if (host === suffix || host.endsWith(`.${suffix}`)) return name;
  return null;
}

function fromRefererDatabase(hostname: string) {
  const labels = hostname.toLowerCase().split(".");
  for (let i = 0; i < labels.length - 1; i++) {
    const name = REFERERS[labels.slice(i).join(".")];
    if (name) return name;
  }
  return null;
}

export function sourceFromReferrer(url: URL) {
  const host = referrerHost(url);
  const lowered = host.toLowerCase();
  const known = fromCustomSources(lowered) ?? fromSuffix(lowered);
  if (known) return known;
  const name = fromRefererDatabase(url.hostname);
  return name ? canonical(name) : host;
}

export function resolveSource(context: ReferralContext) {
  const tagged = taggedSource(context.queryParams);
  if (tagged) return canonical(tagged);
  const url = validReferrer(context);
  return url ? sourceFromReferrer(url) : null;
}

export function formatReferrer(context: ReferralContext) {
  const url = validReferrer(context);
  if (!url) return null;
  return referrerHost(url) + url.pathname.replace(/\/+$/, "");
}

export function referrerSpamHost(referrer: string | null) {
  if (!referrer) return null;
  const url = parseUrlSafe(referrer);
  return url?.hostname ? sanitizeHostname(url.hostname) : null;
}

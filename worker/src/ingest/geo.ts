import { decodeSafe } from "./url";

export type Location = {
  country: string;
  countryName: string;
  region: string;
  regionName: string;
  city: number;
  cityName: string;
};

const IGNORED_COUNTRIES = new Set(["ZZ", "XX", "T1"]);

export function normalizeCountry(value: string | undefined) {
  const code = (value ?? "").toUpperCase();
  return /^[A-Z]{2}$/.test(code) && !IGNORED_COUNTRIES.has(code) ? code : "";
}

let regionNames: Intl.DisplayNames | null = null;

export function countryName(code: string) {
  if (!code) return "";
  try {
    regionNames ??= new Intl.DisplayNames(["en"], { type: "region" });
    return regionNames.of(code) ?? code;
  } catch {
    return code;
  }
}

export function cityId(country: string, region: string, city: string) {
  let hash = 0x811c9dc5;
  for (const char of `${country}|${region}|${city}`) {
    hash ^= char.codePointAt(0) ?? 0;
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 1 || 1;
}

type RawLocation = {
  country?: string;
  regionCode?: string;
  region?: string;
  city?: string;
};

const header = (request: Request, name: string) => {
  const value = request.headers.get(name);
  return value ? decodeSafe(value).trim() : undefined;
};

function rawLocation(request: Request): RawLocation {
  const cf = request.cf as IncomingRequestCfProperties | undefined;
  if (cf?.country)
    return {
      country: cf.country,
      regionCode: cf.regionCode,
      region: cf.region,
      city: cf.city,
    };
  return {
    country: header(request, "x-analytics-country"),
    regionCode: header(request, "x-analytics-region"),
    region: header(request, "x-analytics-region-name"),
    city: header(request, "x-analytics-city"),
  };
}

export function locate(request: Request): Location {
  const raw = rawLocation(request);
  const country = normalizeCountry(raw.country);
  if (!country)
    return {
      country: "",
      countryName: "",
      region: "",
      regionName: "",
      city: 0,
      cityName: "",
    };

  const regionCode = (raw.regionCode ?? "").toUpperCase();
  const region = /^[A-Z0-9]{1,3}$/.test(regionCode)
    ? `${country}-${regionCode}`
    : "";
  const regionName = region ? raw.region || regionCode : "";
  const cityName = raw.city ?? "";
  return {
    country,
    countryName: countryName(country),
    region,
    regionName,
    city: cityName ? cityId(country, region, cityName) : 0,
    cityName,
  };
}

export const VISIT_COLUMNS = [
  "source",
  "referrer",
  "channel",
  "utm_medium",
  "utm_source",
  "utm_campaign",
  "utm_content",
  "utm_term",
  "country",
  "country_name",
  "region",
  "region_name",
  "city",
  "city_name",
  "device",
  "browser",
  "browser_version",
  "os",
  "os_version",
] as const;

export type VisitColumn = (typeof VISIT_COLUMNS)[number];

export type VisitAttributes = Record<VisitColumn, string | number>;

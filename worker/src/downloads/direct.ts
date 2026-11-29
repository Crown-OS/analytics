import { countryName, normalizeCountry } from "../ingest/geo";
import { parseUserAgent } from "../ingest/user-agent";
import { toIsoDate } from "./dates";
import type { ServedRow } from "./repository";
import {
  DOWNLOAD_SOURCES,
  type DownloadSourceId,
  isDownloadSourceId,
  UNKNOWN,
} from "./sources";

export type DirectDownload = {
  source: DownloadSourceId;
  country?: string | null;
  userAgent?: string | null;
};

// Named the way SourceForge reports them, so both sources share one row per OS.
const SOURCEFORGE_OS_NAMES: Record<string, string> = {
  "GNU/Linux": "Linux",
  Ubuntu: "Linux",
  Fedora: "Linux",
  Mac: "Macintosh",
};

function countryOf(code: string | null | undefined) {
  const country = normalizeCountry(code?.trim());
  return country ? countryName(country) : UNKNOWN;
}

function osOf(userAgent: string | null | undefined) {
  const { os } = parseUserAgent(userAgent ?? "");
  return SOURCEFORGE_OS_NAMES[os] ?? (os || UNKNOWN);
}

export function directDownloadRow(
  download: DirectDownload,
  at: Date,
): ServedRow | null {
  if (!isDownloadSourceId(download.source)) return null;
  return {
    date: toIsoDate(at),
    source: DOWNLOAD_SOURCES[download.source],
    country: countryOf(download.country),
    os: osOf(download.userAgent),
  };
}

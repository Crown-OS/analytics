export const DOWNLOAD_SOURCES = {
  cloudflare: "Cloudflare",
  sourceforge: "SourceForge",
} as const;

export type DownloadSourceId = keyof typeof DOWNLOAD_SOURCES;
export type DownloadSource = (typeof DOWNLOAD_SOURCES)[DownloadSourceId];

export const UNKNOWN = "Unknown";

export const isDownloadSourceId = (value: unknown): value is DownloadSourceId =>
  typeof value === "string" && Object.hasOwn(DOWNLOAD_SOURCES, value);

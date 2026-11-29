export const sanitizeHostname = (hostname: string) => {
  const trimmed = hostname.trim();
  return trimmed.startsWith("www.") ? trimmed.slice(4) : trimmed;
};

export function decodeSafe(value: string) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export function decodeQuery(search: string) {
  const params: Record<string, string> = {};
  for (const [key, value] of new URLSearchParams(search)) params[key] = value;
  return params;
}

export function parseUrlSafe(value: string) {
  try {
    return new URL(value.trim());
  } catch {
    return null;
  }
}

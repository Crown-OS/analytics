export type Viewer = { email: string };

export function userId(email: string) {
  let hash = 0x811c9dc5;
  for (const char of email.toLowerCase()) {
    hash ^= char.codePointAt(0) ?? 0;
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 2) + 2;
}

export const VIEWER_ID = 1;

export const ownerId = (ownerEmail: string | null, viewer: Viewer) =>
  ownerEmail === null
    ? null
    : ownerEmail === viewer.email
      ? VIEWER_ID
      : userId(ownerEmail);

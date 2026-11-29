import { isUnauthorized, redirectToLogin } from "@/auth/login-redirect";
import type { SavedSegments } from "@/dashboard/filtering/segments";
import { parseSegments } from "@/dashboard/filtering/segments-context";
import { type PlausibleSite, parseSite } from "@/dashboard/site-context";
import { Role, type UserContextValue } from "@/dashboard/user-context";

export type Me = { email: string; id?: number };

export type Session = {
  site: PlausibleSite;
  me: Me;
  user: UserContextValue;
  segments: SavedSegments;
};

export class UnauthorizedError extends Error {
  constructor() {
    super("Unauthorized");
    this.name = "UnauthorizedError";
  }
}

const DEFAULT_USER_ID = 1;

async function fetchJson<T>(path: string, fallback?: T): Promise<T> {
  const response = await fetch(path, {
    headers: { Accept: "application/json" },
  });
  if (isUnauthorized(response)) {
    redirectToLogin();
    throw new UnauthorizedError();
  }
  if (response.status === 404 && fallback !== undefined) {
    return fallback;
  }
  if (!response.ok) {
    throw new Error(`${path} responded with ${response.status}`);
  }
  return response.json();
}

function toUser(me: Me): UserContextValue {
  return {
    loggedIn: true,
    id: me.id ?? DEFAULT_USER_ID,
    role: Role.owner,
    team: { identifier: null, hasConsolidatedView: false },
  };
}

export async function loadSession(): Promise<Session> {
  const [siteJson, me] = await Promise.all([
    fetchJson<Partial<PlausibleSite>>("/api/site"),
    fetchJson<Me>("/api/me"),
  ]);
  const site = parseSite(siteJson);
  const segments = await fetchJson<unknown[]>(
    `/api/${encodeURIComponent(site.domain)}/segments`,
    [],
  );
  return { site, me, user: toUser(me), segments: parseSegments(segments) };
}

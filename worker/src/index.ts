import { finishLogin, logout, startLogin } from "./auth/google";
import { readSession } from "./auth/session";
import { handleDownloadsApi, syncDownloads } from "./downloads";
import type { Env } from "./env";
import { handleFavicon, isFaviconPath } from "./favicon";
import { json, redirect } from "./http";
import { handleEvent } from "./ingest";
import { handleSiteApi, handleStatsApi, isSiteApi } from "./stats";

export { DownloadLedger } from "./downloads";

const PUBLIC_ASSET_PREFIXES = [
  "/_next/",
  "/login",
  "/favicon",
  "/icon",
  "/apple-icon",
];

const isPublicAsset = (pathname: string) =>
  PUBLIC_ASSET_PREFIXES.some((prefix) => pathname.startsWith(prefix));

async function handlePrivate(request: Request, env: Env, url: URL) {
  const session = await readSession(request, env);
  if (!session) {
    if (url.pathname.startsWith("/api/"))
      return json({ error: "Unauthorized" }, { status: 401 });
    return redirect(
      `/login?return_to=${encodeURIComponent(url.pathname + url.search)}`,
    );
  }
  if (isFaviconPath(url.pathname)) return handleFavicon(url);
  if (url.pathname === "/api/me") return json({ email: session.email });
  if (url.pathname.startsWith("/api/downloads"))
    return handleDownloadsApi(request, env, url);
  if (url.pathname.startsWith("/api/stats/"))
    return handleStatsApi(request, env, url);
  if (isSiteApi(url.pathname))
    return handleSiteApi(request, env, url, { email: session.email });
  if (url.pathname.startsWith("/api/"))
    return json({ error: "Not found" }, { status: 404 });
  return env.ASSETS.fetch(request);
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname === "/api/event") return handleEvent(request, env, ctx);
    if (url.pathname === "/auth/login") return startLogin(request, env);
    if (url.pathname === "/auth/callback") return finishLogin(request, env);
    if (url.pathname === "/auth/logout") return logout();
    if (isPublicAsset(url.pathname) && !isFaviconPath(url.pathname))
      return env.ASSETS.fetch(request);
    return handlePrivate(request, env, url);
  },
  async scheduled(_controller, env, ctx) {
    ctx.waitUntil(syncDownloads(env));
  },
} satisfies ExportedHandler<Env>;

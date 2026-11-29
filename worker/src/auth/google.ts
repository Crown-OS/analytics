import type { Env } from "../env";
import { cookie, readCookie, redirect } from "../http";
import { clearedSessionCookie, sessionCookie } from "./session";
import {
  decodeJwtPayload,
  randomToken,
  signToken,
  verifyToken,
} from "./signed-token";

const STATE_COOKIE = "crownos_analytics_oauth";
const STATE_SECONDS = 600;
const AUTHORIZE_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const GOOGLE_ISSUERS = new Set([
  "https://accounts.google.com",
  "accounts.google.com",
]);

type OAuthState = { nonce: string; returnTo: string; exp: number };
type GoogleIdToken = {
  iss: string;
  aud: string;
  email?: string;
  email_verified?: boolean;
  exp: number;
};

const callbackUrl = (request: Request) =>
  new URL("/auth/callback", request.url).toString();

const safeReturnPath = (value: string | null) =>
  value?.startsWith("/") && !value.startsWith("//") ? value : "/";

const allowedEmails = (env: Env) =>
  new Set(
    env.ALLOWED_EMAILS.split(",")
      .map((email) => email.trim().toLowerCase())
      .filter(Boolean),
  );

const deny = (reason: string) =>
  redirect(`/login?error=${encodeURIComponent(reason)}`, {
    "Set-Cookie": cookie(STATE_COOKIE, "", 0, "/auth"),
  });

export async function startLogin(request: Request, env: Env) {
  const nonce = randomToken();
  const returnTo = safeReturnPath(
    new URL(request.url).searchParams.get("return_to"),
  );
  const exp = Math.floor(Date.now() / 1000) + STATE_SECONDS;
  const state = await signToken({ nonce, returnTo, exp }, env.SESSION_SECRET);
  const url = new URL(AUTHORIZE_URL);
  url.search = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID,
    redirect_uri: callbackUrl(request),
    response_type: "code",
    scope: "openid email",
    prompt: "select_account",
    state: nonce,
  }).toString();
  return redirect(url.toString(), {
    "Set-Cookie": cookie(STATE_COOKIE, state, STATE_SECONDS, "/auth"),
  });
}

async function exchangeCode(code: string, request: Request, env: Env) {
  const response = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: env.GOOGLE_CLIENT_ID,
      client_secret: env.GOOGLE_CLIENT_SECRET,
      redirect_uri: callbackUrl(request),
      grant_type: "authorization_code",
    }),
  });
  if (!response.ok) return null;
  const { id_token } = (await response.json()) as { id_token?: string };
  return id_token ? decodeJwtPayload<GoogleIdToken>(id_token) : null;
}

export async function finishLogin(request: Request, env: Env) {
  const params = new URL(request.url).searchParams;
  const stateToken = readCookie(request, STATE_COOKIE);
  const state = stateToken
    ? await verifyToken<OAuthState>(stateToken, env.SESSION_SECRET)
    : null;
  const code = params.get("code");
  if (!state || !code || params.get("state") !== state.nonce)
    return deny("expired");

  const identity = await exchangeCode(code, request, env);
  const email = identity?.email?.toLowerCase();
  const trusted =
    identity &&
    GOOGLE_ISSUERS.has(identity.iss) &&
    identity.aud === env.GOOGLE_CLIENT_ID &&
    identity.email_verified === true &&
    identity.exp > Date.now() / 1000;
  if (!trusted || !email) return deny("google");
  if (!allowedEmails(env).has(email)) return deny("not_allowed");

  const headers = new Headers({ Location: state.returnTo });
  headers.append("Set-Cookie", await sessionCookie(email, env));
  headers.append("Set-Cookie", cookie(STATE_COOKIE, "", 0, "/auth"));
  return new Response(null, { status: 302, headers });
}

export const logout = () =>
  redirect("/login", { "Set-Cookie": clearedSessionCookie() });

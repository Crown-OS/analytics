import type { Env } from "../env";
import { cookie, readCookie } from "../http";
import { signToken, verifyToken } from "./signed-token";

const SESSION_COOKIE = "crownos_analytics_session";
const SESSION_SECONDS = 60 * 60 * 24 * 30;

export type Session = { email: string; exp: number };

export async function readSession(request: Request, env: Env) {
  const token = readCookie(request, SESSION_COOKIE);
  return token ? verifyToken<Session>(token, env.SESSION_SECRET) : null;
}

export async function sessionCookie(email: string, env: Env) {
  const exp = Math.floor(Date.now() / 1000) + SESSION_SECONDS;
  const token = await signToken({ email, exp }, env.SESSION_SECRET);
  return cookie(SESSION_COOKIE, token, SESSION_SECONDS);
}

export const clearedSessionCookie = () => cookie(SESSION_COOKIE, "", 0);

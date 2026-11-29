import type { Env } from "../env";
import { materializeCompletedDays } from "../stats/rollup/materialize";
import { ingest } from "./pipeline";
import { buildRequest, parseBody, type ValidationErrors } from "./request";

const MAX_BODY_BYTES = 1_000_000;

function corsHeaders(request: Request): Record<string, string> {
  return {
    "Access-Control-Allow-Origin": request.headers.get("Origin") ?? "*",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Allow-Credentials": "true",
    "Access-Control-Max-Age": "1728000",
    Vary: "Origin",
  };
}

const text = (
  request: Request,
  body: string,
  status: number,
  extra: Record<string, string> = {},
) =>
  new Response(body, {
    status,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      ...corsHeaders(request),
      ...extra,
    },
  });

const invalid = (request: Request, errors: ValidationErrors) =>
  Response.json({ errors }, { status: 400, headers: corsHeaders(request) });

const dropped = (request: Request) =>
  text(request, "ok", 202, { "x-plausible-dropped": "1" });

async function readBody(request: Request) {
  const body = await request.text();
  return body.length > MAX_BODY_BYTES ? null : parseBody(body);
}

export async function handleEvent(
  request: Request,
  env: Env,
  ctx: ExecutionContext,
): Promise<Response> {
  if (request.method === "OPTIONS")
    return new Response(null, { status: 204, headers: corsHeaders(request) });
  if (request.method !== "POST")
    return text(request, "Method not allowed", 405, { Allow: "POST, OPTIONS" });

  const body = await readBody(request);
  if (!body)
    return invalid(request, {
      request: ["Unable to parse request body as json"],
    });

  const parsed = buildRequest(body);
  if (!parsed.ok) return invalid(request, parsed.errors);

  const now = Math.floor(Date.now() / 1000);
  try {
    const outcome = await ingest(
      env.DB,
      env.SITE_DOMAIN,
      parsed.request,
      {
        ip: request.headers.get("CF-Connecting-IP") ?? "",
        userAgent: request.headers.get("User-Agent") ?? "",
        geo: request,
      },
      now,
    );
    if (outcome.dropped) return dropped(request);
    if (outcome.saltsRotated)
      ctx.waitUntil(materializeCompletedDays(env.DB, now));
    return text(request, "ok", 202);
  } catch (error) {
    console.error("ingest failed", error);
    return dropped(request);
  }
}

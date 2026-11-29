export const json = (body: unknown, init: ResponseInit = {}) =>
  Response.json(body, init);

export const notFound = () => json({ error: "Not found" }, { status: 404 });

export const redirect = (location: string, headers: HeadersInit = {}) =>
  new Response(null, {
    status: 302,
    headers: {
      Location: location,
      ...Object.fromEntries(new Headers(headers)),
    },
  });

export function readCookie(request: Request, name: string) {
  const header = request.headers.get("Cookie") ?? "";
  for (const part of header.split(";")) {
    const [key, ...value] = part.trim().split("=");
    if (key === name) return decodeURIComponent(value.join("="));
  }
  return null;
}

export function cookie(
  name: string,
  value: string,
  maxAgeSeconds: number,
  path = "/",
) {
  return `${name}=${encodeURIComponent(value)}; Path=${path}; Max-Age=${maxAgeSeconds}; HttpOnly; Secure; SameSite=Lax`;
}

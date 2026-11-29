const encoder = new TextEncoder();

const toBase64Url = (bytes: ArrayBuffer | Uint8Array) =>
  btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");

const fromBase64Url = (value: string) =>
  atob(value.replace(/-/g, "+").replace(/_/g, "/"));

const hmacKey = (secret: string) =>
  crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );

export async function signToken(payload: object, secret: string) {
  const body = toBase64Url(encoder.encode(JSON.stringify(payload)));
  const signature = await crypto.subtle.sign(
    "HMAC",
    await hmacKey(secret),
    encoder.encode(body),
  );
  return `${body}.${toBase64Url(signature)}`;
}

export async function verifyToken<T extends { exp: number }>(
  token: string,
  secret: string,
): Promise<T | null> {
  const [body, signature] = token.split(".");
  if (!body || !signature) return null;
  const signatureBytes = Uint8Array.from(fromBase64Url(signature), (c) =>
    c.charCodeAt(0),
  );
  const valid = await crypto.subtle.verify(
    "HMAC",
    await hmacKey(secret),
    signatureBytes,
    encoder.encode(body),
  );
  if (!valid) return null;
  const payload = JSON.parse(fromBase64Url(body)) as T;
  return payload.exp > Date.now() / 1000 ? payload : null;
}

export const decodeJwtPayload = <T>(jwt: string) =>
  JSON.parse(fromBase64Url(jwt.split(".")[1] ?? "")) as T;

export const randomToken = () =>
  toBase64Url(crypto.getRandomValues(new Uint8Array(24)));

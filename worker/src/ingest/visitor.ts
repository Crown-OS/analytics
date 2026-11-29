const encoder = new TextEncoder();
const CACHE_MS = 5 * 60 * 1000;
const DAY_SECONDS = 86400;

export type Salts = { day: string; current: string; previous: string | null };

type SaltRow = { day: string; salt: string };

let cached: { salts: Salts; expires: number } | null = null;
const keys = new Map<string, Promise<CryptoKey>>();

export const utcDay = (seconds: number) =>
  new Date(seconds * 1000).toISOString().slice(0, 10);

const randomSalt = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");

const readSalts = async (db: D1Database) =>
  (
    await db
      .prepare("SELECT day, salt FROM salts ORDER BY day DESC LIMIT 2")
      .all<SaltRow>()
  ).results;

export async function loadSalts(
  db: D1Database,
  now: number,
): Promise<{ salts: Salts; rotated: boolean }> {
  const day = utcDay(now);
  if (cached && cached.salts.day === day && cached.expires > Date.now())
    return { salts: cached.salts, rotated: false };

  let rows = await readSalts(db);
  let rotated = false;
  if (rows[0]?.day !== day) {
    await db.batch([
      db
        .prepare("INSERT OR IGNORE INTO salts (day, salt) VALUES (?, ?)")
        .bind(day, randomSalt()),
      db
        .prepare("DELETE FROM salts WHERE day < ?")
        .bind(utcDay(now - 2 * DAY_SECONDS)),
    ]);
    rows = await readSalts(db);
    rotated = true;
  }
  const [current, previous] = rows;
  if (!current) throw new Error("salt unavailable");
  const salts = {
    day,
    current: current.salt,
    previous: previous?.salt ?? null,
  };
  cached = { salts, expires: Date.now() + CACHE_MS };
  return { salts, rotated };
}

export function resetSaltCache() {
  cached = null;
}

function hmacKey(salt: string) {
  let key = keys.get(salt);
  if (!key) {
    key = crypto.subtle.importKey(
      "raw",
      encoder.encode(salt),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"],
    );
    keys.set(salt, key);
    if (keys.size > 4) keys.delete(keys.keys().next().value as string);
  }
  return key;
}

export function rootDomain(hostname: string) {
  if (hostname === "(none)" || /^\d+\.\d+\.\d+\.\d+$/.test(hostname))
    return hostname;
  return hostname.split(".").slice(-2).join(".");
}

export type VisitorInput = {
  userAgent: string;
  ip: string;
  domain: string;
  hostname: string;
};

export async function visitorId(salt: string, input: VisitorInput) {
  const data =
    input.userAgent + input.ip + input.domain + rootDomain(input.hostname);
  const digest = new Uint8Array(
    await crypto.subtle.sign("HMAC", await hmacKey(salt), encoder.encode(data)),
  );
  let id = 0;
  for (let i = 0; i < 6; i++) id = id * 256 + (digest[i] ?? 0);
  return id || 1;
}

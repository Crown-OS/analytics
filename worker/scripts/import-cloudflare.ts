import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import {
  CLOUDFLARE_SOURCE,
  type CloudflareRow,
  toImportedRows,
} from "../src/imports/cloudflare";
import { importStatements } from "../src/imports/sql";
import {
  dateWindows,
  fetchComplete,
  type Window,
} from "../src/imports/windows";
import { addDays, toDay } from "../src/stats/time/dates";

const GRAPHQL = "https://api.cloudflare.com/client/v4/graphql";
const LIMIT = 10_000;
const WINDOW_DAYS = 31;
const RETENTION_DAYS = 183;
const DATABASE = "crownos-analytics";

type Options = {
  target: "--local" | "--remote";
  from: string | null;
  to: string | null;
  account: string;
  host: string;
  persistTo: string | null;
  dryRun: boolean;
};

function parseOptions(argv: string[]): Options {
  const value = (flag: string) => {
    const index = argv.indexOf(flag);
    return index >= 0 ? (argv[index + 1] ?? null) : null;
  };
  const local = argv.includes("--local");
  const remote = argv.includes("--remote");
  if (local === remote) fail("pass exactly one of --local or --remote");
  return {
    target: local ? "--local" : "--remote",
    from: value("--from"),
    to: value("--to"),
    account: value("--account") ?? "f135f1dca32520651833b45d982df857",
    host: value("--host") ?? "crownos.org",
    persistTo: value("--persist-to"),
    dryRun: argv.includes("--dry-run"),
  };
}

function fail(message: string): never {
  console.error(`import:cloudflare: ${message}`);
  process.exit(1);
}

function wrangler(args: string[]) {
  const result = spawnSync("bunx", ["wrangler", ...args], { encoding: "utf8" });
  if (result.status !== 0)
    fail(
      `wrangler ${args.slice(0, 3).join(" ")} failed\n${result.stderr || result.stdout}`,
    );
  return result.stdout;
}

const WRANGLER_CONFIG = join(
  homedir(),
  ".config/.wrangler/config/default.toml",
);

function readWranglerToken() {
  const config = readFileSync(WRANGLER_CONFIG, "utf8");
  const token = config.match(/^oauth_token\s*=\s*"([^"]+)"/m)?.[1];
  const expires = config.match(/^expiration_time\s*=\s*"([^"]+)"/m)?.[1];
  return {
    token,
    expired: expires ? Date.parse(expires) < Date.now() + 60_000 : false,
  };
}

function apiToken() {
  if (process.env.CLOUDFLARE_API_TOKEN) return process.env.CLOUDFLARE_API_TOKEN;
  let current = readWranglerToken();
  if (current.expired) {
    wrangler(["whoami"]);
    current = readWranglerToken();
  }
  if (!current.token || current.expired)
    fail(
      "no valid Cloudflare token; run `bunx wrangler login` or set CLOUDFLARE_API_TOKEN",
    );
  return current.token;
}

const d1Args = (options: Options) => [
  "d1",
  "execute",
  DATABASE,
  options.target,
  ...(options.persistTo ? ["--persist-to", options.persistTo] : []),
];

function d1Query<T>(options: Options, sql: string): T[] {
  const output = wrangler([...d1Args(options), "--json", "--command", sql]);
  const parsed = JSON.parse(output.slice(output.indexOf("["))) as {
    results: T[];
  }[];
  return parsed[0]?.results ?? [];
}

const QUERY = `query RumImport($account: String!, $host: String!, $from: Date!, $to: Date!, $limit: Int!) {
  viewer {
    accounts(filter: { accountTag: $account }) {
      rumPageloadEventsAdaptiveGroups(
        limit: $limit
        filter: { requestHost: $host, date_geq: $from, date_leq: $to }
        orderBy: [date_ASC, count_DESC]
      ) {
        count
        sum { visits }
        dimensions { date requestPath refererHost countryName userAgentBrowser userAgentOS deviceType }
      }
    }
  }
}`;

type GraphResult = {
  data?: {
    viewer: {
      accounts: { rumPageloadEventsAdaptiveGroups: CloudflareRow[] }[];
    };
  };
  errors?: { message: string }[];
};

async function fetchWindow(
  token: string,
  options: Options,
  [from, to]: Window,
) {
  const response = await fetch(GRAPHQL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      query: QUERY,
      variables: {
        account: options.account,
        host: options.host,
        from,
        to,
        limit: LIMIT,
      },
    }),
  });
  const result = (await response.json()) as GraphResult;
  if (result.errors?.length)
    fail(
      `GraphQL ${from}..${to}: ${result.errors.map((e) => e.message).join("; ")}`,
    );
  return result.data?.viewer.accounts[0]?.rumPageloadEventsAdaptiveGroups ?? [];
}

async function main() {
  const options = parseOptions(process.argv.slice(2));
  const today = toDay(Math.floor(Date.now() / 1000));
  const native = d1Query<{ first: number | null }>(
    options,
    "SELECT min(ts) AS first FROM events",
  )[0]?.first;
  const nativeStart = native ? toDay(native) : today;
  const latest = addDays(nativeStart, -1);
  const to = options.to && options.to < latest ? options.to : latest;
  const from = options.from ?? addDays(today, -RETENTION_DAYS);
  if (from > to)
    fail(
      `nothing to import: ${from} is after ${to} (native tracking starts ${nativeStart})`,
    );

  const token = apiToken();
  const rows: CloudflareRow[] = [];
  for (const window of dateWindows(from, to, WINDOW_DAYS))
    rows.push(
      ...(await fetchComplete(window, LIMIT, (w) =>
        fetchWindow(token, options, w),
      )),
    );

  const result = toImportedRows(rows, options.host);
  console.log(
    `Fetched ${rows.length} Cloudflare groups for ${options.host}, ${from}..${to}`,
  );
  console.log(
    `Mapped ${result.days} days: ${result.pageviews} pageviews, ${result.visits} visits (visitors estimated from visits); excluded ${result.excludedPageviews} automation pageviews`,
  );

  const statements = importStatements(result.rows, {
    source: CLOUDFLARE_SOURCE,
    from,
    to,
    now: Math.floor(Date.now() / 1000),
  });
  const directory = mkdtempSync(join(tmpdir(), "crownos-import-"));
  const file = join(directory, "cloudflare-import.sql");
  writeFileSync(file, `${statements.join(";\n")};\n`);
  if (options.dryRun) {
    console.log(`Dry run: SQL written to ${file}`);
    return;
  }
  wrangler([...d1Args(options), "--yes", "--file", file]);
  rmSync(directory, { recursive: true, force: true });

  const [run] = d1Query<{
    first_day: string;
    last_day: string;
    pageviews: number;
    visits: number;
  }>(
    options,
    `SELECT first_day, last_day, pageviews, visits FROM import_runs WHERE source = '${CLOUDFLARE_SOURCE}'`,
  );
  if (!run) fail("import finished but no import_runs row was found");
  console.log(
    `Imported into ${DATABASE} (${options.target.slice(2)}): ${run.first_day}..${run.last_day}, ${run.pageviews} pageviews, ${run.visits} visits`,
  );
}

await main();

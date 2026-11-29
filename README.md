# CrownOS Analytics

Privacy-friendly website analytics for [crownos.org](https://crownos.org), served from a Cloudflare Worker at analytics.crownos.org.

- `src/` is the dashboard: a Next.js static export that ships one SPA shell (`out/index.html`) for every dashboard path, plus a static `/login` page.
- `worker/` is the backend: event ingestion, Google sign-in, and the stats API the dashboard calls.

## Development

```sh
bun install
bun run build      # static export into out/
bun run typecheck
bun run lint
bun run preview    # build, then serve out/ through the Worker with wrangler dev
```

## Deploying

Everything runs on Cloudflare's free plan: one Worker (static dashboard and API), one D1 database and a daily cron.

```sh
bunx wrangler login
bunx wrangler d1 create crownos-analytics        # once; put the id in wrangler.jsonc
bunx wrangler secret put GOOGLE_CLIENT_ID         # Google OAuth web client
bunx wrangler secret put GOOGLE_CLIENT_SECRET
bunx wrangler secret put SESSION_SECRET           # e.g. openssl rand -hex 32
bunx wrangler secret put ALLOWED_EMAILS           # comma-separated Google accounts
bun run deploy                                    # build, apply D1 migrations, deploy
```

The Google OAuth client needs `https://analytics.crownos.org/auth/callback` (and `http://localhost:8787/auth/callback` for `bun run preview`) as redirect URIs. For local work, put the same four values in `.dev.vars`.

Events arrive at `POST /api/event` in the format of Plausible's tracker. crownos.org forwards them from its own `/a/event` path over a service binding, adding `x-analytics-country`, `x-analytics-region`, `x-analytics-region-name` and `x-analytics-city` from Cloudflare's geolocation. The cron at 03:15 UTC pulls SourceForge's download stats for the ISO. download.crownos.org counts each ISO download that starts at byte 0 by calling the `DownloadLedger` entrypoint over a service binding; it has no public route.

## Layout

| Path | Contents |
| --- | --- |
| `src/app` | Next.js routes: the catch-all SPA shell (`[[...slug]]`) and `/login` |
| `src/shell` | Page chrome (header, footer, user menu) and session bootstrap (`/api/site`, `/api/me`, segments) |
| `src/auth` | Login page form and the 401 redirect to `/login?return_to=…` |
| `src/dashboard` | The dashboard, ported from Plausible Analytics CE |
| `src/dashboard/stats/downloads` | The CrownOS downloads report: clicks against served ISO downloads, by source (Cloudflare, SourceForge), country and OS |
| `src/styles` | Tailwind 4 styles |
| `worker/src/ingest` | Event ingestion: visitor hashing, sessions, sources, bots, geolocation |
| `worker/src/stats` | The stats query engine on D1, with daily rollups and response caching |
| `worker/src/downloads` | Served downloads by source: the SourceForge sync, the `DownloadLedger` entrypoint that counts Cloudflare downloads, and the downloads API |
| `worker/src/auth` | Google sign-in and signed session cookies |
| `worker/migrations` | D1 schema |

## License

CrownOS Analytics is free software, licensed under the GNU Affero General Public License v3.0 or later. See [LICENSE.md](LICENSE.md).

The dashboard (`src/dashboard`, `src/styles`, `src/types`, `src/data` and the icons in `public/images`) and the ingestion, query and favicon logic plus their data files in `worker/` are derived from [Plausible Analytics Community Edition](https://github.com/plausible/analytics), © Plausible Insights OÜ, licensed under AGPL-3.0-or-later. It has been modified: rebranded, adapted to Next.js and React 19, and stripped of the features that need Plausible's own backend. Proprietary parts of Plausible (funnels, exploration) are not included. "Plausible" is a trademark of Plausible Insights OÜ. This project is not affiliated with or endorsed by Plausible.

Because the dashboard runs as a network service, the complete corresponding source code is published at <https://github.com/Crown-OS/analytics>, and the dashboard links to it.

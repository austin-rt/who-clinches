# AI Guide

College football tiebreaker simulation app. Read the code for implementation details — this doc covers only what code can't tell you.

## Rules

- **No `eslint-disable`** — fix the code instead
- **No inline type imports** — no `Promise<import('./path').Type>` syntax
- **No code comments** — write self-documenting code; existing comments remain
- **File deletions last** — delete only after all changes pass lint, typecheck, and tests
- **Never edit `docs/tiebreaker-rules/*.txt`** — singular source of truth extracted from official conference PDFs

## Non-Obvious Behavior

- **Score normalization**: Non-SEC overrides are normalized to 1-0 (W/L) before simulation. A share link's hash uses the picks as typed. Only SEC Rule E uses exact scoring margin.
- **CFBD API key rotation**: `CFBD_API_KEY` is comma-separated for rotation **locally only**. Any Vercel deployment (preview and production) uses a single Tier 3 key and never rotates. Preview shares the production key because preview traffic is negligible and Tier 3 is required for GraphQL.
- **Admin dashboard**: `/admin` and `/api/admin/*` return 404 in production. On preview and locally they return 404 without an admin session. Sign in on the site as `RESEND_ADMIN_EMAIL` to get one. It lasts 30 days in `AdminSession` and ends at sign-out. Each admin route calls `isAdminAllowed` itself.
- **Sign-in link**: Goes only by email, never in a response. A local run also prints it in the terminal.
- **DaisyUI `.btn` override**: Default button colors are stripped — new button variants must have explicit color classes defined.
- **Same-origin check**: `/api` requests are checked in middleware, not route handlers, in production/preview. A request from outside a browser needs an `Origin` header that matches the host. Webhook and cron routes are exempt.
- **Chat credits**: A free message needs room in two 4-hour windows: one per signed cookie (database) and one per IP address (Redis, deployed environments only). Both numbers are in `lib/chat/free-limits.ts`. Credits drain once either window is used up. The admin "Rate Limiting" switch turns off the per-cookie window only.
- **CFBD chat tool**: AI can call any CFBD endpoint except a small denylist. Live-data endpoints skip Redis cache for the current season only.
- **Chat models**: `lib/chat/free-models.ts` asks a free model on NVIDIA or Cloudflare Workers AI, picked at random for each call. When one refuses, the other answers, and the one that refused rests (Redis sorted set `chat:rests`, scored by when each rest ends, which keeps the later end when two rests overlap). When both rest, the chat answers 503 `provider_limit` before it counts a message. Nothing the chat calls may cost money, so no account it uses (NVIDIA, Cloudflare, Voyage) may have a payment method.
- **Chat data**: Every question carries the site's own standings, tiebreaker results and scores for its league, from `lib/cfb/chat/context-assembly.ts` and `lib/nfl/chat/nfl-context.ts`. The model gets any other league with the `get_standings` tool. A "what if" question must call the simulator first, `simulate_scenario` for college and `simulate_nfl_scenario` for the NFL. The small free models misread anything they have to work out, so that text states each answer outright, such as a team's last game and games left.
- **Chat league**: `lib/chat/pick-league.ts` decides from the question, then the page, which league and team a question is about, and settles names the NFL and a college share. A home page question that names no league gets a question back.
- **Stopped answers**: `supportsCancellation` in `vercel.json` tells the chat route when a visitor stops an answer or leaves. Without it the message is not given back.
- **RAG cron dedup**: Monthly cron refreshes static CFBD sources. Hash comparison skips Voyage embedding when data is unchanged.

## Environments

- **Production**: https://whoclinches.com (`main` branch, `VERCEL_ENV=production`)
- **Preview**: https://preview.whoclinches.com (`develop` branch, `VERCEL_ENV=preview`)
- **Local**: http://localhost:3000

## Preview Bypass

Preview has Vercel Protection. For browser testing (Playwright MCP), inject the bypass header before navigating:

```js
await page.setExtraHTTPHeaders({
  'x-vercel-protection-bypass': process.env.VERCEL_AUTOMATION_BYPASS_SECRET,
});
```

Cookie/query-param approaches fail because Vercel redirects server-side before checking them, breaking sub-resource requests (CSS, JS, fonts).

## Environment Variables

| Variable                          | Required           | Description                                                                                            |
| --------------------------------- | ------------------ | ------------------------------------------------------------------------------------------------------ |
| `CFBD_API_KEY`                    | Yes                | Comma-separated pool for local rotation. Preview and production: one Tier 3 key                        |
| `NVIDIA_API_KEY`                  | For AI chat        | Free chat models. Either provider alone runs the chat                                                  |
| `CLOUDFLARE_AI_TOKEN`             | For AI chat        | Free chat models on Workers AI, on an account on the Workers free plan                                 |
| `CLOUDFLARE_ACCOUNT_ID`           | For AI chat        | The account of the token above                                                                         |
| `UPSTASH_REDIS_REST_URL`          | No                 | Always-on in production; toggleable via admin in dev/preview                                           |
| `UPSTASH_REDIS_REST_TOKEN`        | No                 | Paired with above                                                                                      |
| `DATABASE_URL`                    | Yes (prod/preview) | Neon pooled PostgreSQL URL for Prisma                                                                  |
| `DIRECT_URL`                      | Yes (prod/preview) | Neon non-pooled URL for Prisma migrations                                                              |
| `VERCEL_AUTOMATION_BYPASS_SECRET` | No                 | Passes Vercel's sign-in on preview                                                                     |
| `VOYAGE_API_KEY`                  | No                 | Voyage AI embeddings for RAG knowledge base                                                            |
| `CHAT_IDENTITY_SECRET`            | Yes                | HMAC signing key for anonymous chat cookies                                                            |
| `CRON_SECRET`                     | Yes (prod/preview) | Bearer token for Vercel cron job auth                                                                  |
| `RESEND_API_KEY`                  | No                 | Email delivery for magic links and notifications                                                       |
| `RESEND_ADMIN_EMAIL`              | No                 | Admin sign-in address and notification recipient (default: `whoclinches@austinrt.com`)                 |
| `BMC_WEBHOOK_SECRET`              | No                 | HMAC verification for Buy Me a Coffee webhooks                                                         |
| `CFBD_GRAPHQL_QUERIES`            | No                 | Production only. `true` routes games/teams through GraphQL; unset = off                                |
| `CFBD_GRAPHQL_SUBSCRIPTIONS`      | No                 | Production only. `true` enables the live subscription stream; unset = off                              |
| `CFBD_GRAPHQL_AI`                 | No                 | `true` gives the AI chat a validated GraphQL tool. Kill without redeploy: `SET cfbd:gql-ai:disabled 1` |

## CI & Branch Protection

- **Pre-push hook**: `tsc --noEmit` + `npm run test:all` (Jest) + `npx playwright test` (e2e). Blocks push on failure.
- **GitHub Actions**: `tsc --noEmit` + `npm test` + `npx playwright test` on push to `main`/`develop` and PRs. E2E job uses `FIXTURE_YEAR=2025` with Neon DB secrets.
- **Branch ruleset**: PRs to `main` must come from `develop`. Owner bypasses for direct pushes.

## Constraints

- **Vercel timeouts**: 300s (Hobby, with fluid compute)
- **CFBD API**: Free: 1,000/month, Tier 2: $1/month, Tier 3+: higher for in-season
- **Rate limiting**: 60 req/min per IP sliding window on every `/api` request in production/preview, except webhooks, cron and admin.
- **Redis**: Always-on in production. Toggleable via admin dashboard in dev/preview.

## External Analytics Gaps

See `docs/guides/external-analytics-by-conference.md` for the known gap between what official tiebreaker rules require and what CFBD provides. This affects correctness decisions for every conference's Team Rating Score implementation.

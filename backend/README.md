# Animated Card Maker — Backend (Cloudflare Worker + D1)

Master prompt §5 implementation. **Status: code ready, NOT deployed.**
**BLOCKED — deploy needs owner credentials** (Cloudflare account, Gumroad/Ko-fi
tokens). No secret value exists in this folder — only env var names.

## Endpoints
| Method | Path | Purpose |
|---|---|---|
| POST | `/api/webhooks/gumroad?secret=…` | Gumroad Ping: sale / refund / chargeback / dispute (idempotent) |
| POST | `/api/webhooks/kofi` | Ko-fi webhook (verification token checked, idempotent) |
| POST | `/api/verify-license` | Gumroad key server-to-server, `uses === 1` only, binds 1 device, returns signed entitlement token |
| POST | `/api/verify-kofi-code` | Emailed Ko-fi one-time code, binds 1 device |
| GET | `/api/entitlement` | Re-check on every app open (refund revokes) — `Authorization: Bearer <token>` |
| POST | `/api/export-token` | Single-use 60-second export token (clean PNG/MP4 gate) |
| GET | `/api/download/:asset?token=…` | Verified download + `download_events` log (needs R2/KV `ASSETS` binding) |
| GET | `/api/orders/:orderId?email=…` | Order status (email must match stored hash) |
| GET | `/api/health` | Liveness |

## Deploy steps (owner, free tier)
1. `npm i -g wrangler && wrangler login` (owner signs in himself).
2. `wrangler d1 create acm-db` → paste the returned `database_id` into `wrangler.toml`.
3. `wrangler d1 execute acm-db --file=schema.sql`
4. Set secrets (values typed by owner, never in chat/files):
   `wrangler secret put GUMROAD_ACCESS_TOKEN`
   `wrangler secret put GUMROAD_WEBHOOK_SECRET` (any long random string; same value goes in the Gumroad Ping URL `?secret=`)
   `wrangler secret put KOFI_VERIFICATION_TOKEN` (from Ko-fi webhook settings)
   `wrangler secret put TOKEN_SIGNING_SECRET` (long random string)
   `wrangler secret put ADMIN_API_TOKEN`
5. `wrangler deploy`
6. Gumroad → product `bbnegg` → Ping URL = `https://<worker>/api/webhooks/gumroad?secret=<GUMROAD_WEBHOOK_SECRET>`.
7. Ko-fi → Settings → Webhooks → URL = `https://<worker>/api/webhooks/kofi`.
8. Optional downloads: create R2 bucket, add `[[r2_buckets]] binding="ASSETS"` to wrangler.toml, upload printable packs.
9. Point the site frontend at the Worker origin (separate change, staging first).

## Security notes
- License keys / Ko-fi codes / emails stored only as HMAC-SHA256 hashes.
- `uses` missing/null from Gumroad = rejected (P0-6). Second device = rejected (P0-2).
- Refund/chargeback/dispute webhook revokes license + device (P0-3).
- Duplicate webhook delivery is a no-op (`webhook_events` PK).
- Ko-fi code registry: insert the HMAC hash of each emailed code into `licenses`
  (`provider='kofi'`) — plain codes are never stored.

## Test status
- `node --check src/index.js` — PASS (syntax only).
- Live webhook/license tests — NOT TESTED (needs deployed Worker + provider test sale).

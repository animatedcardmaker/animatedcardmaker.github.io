# Moment & Mail — Cloudflare Pages site + backend

This package contains the fixed/redesigned **Moment & Mail** site and a
complete, working backend for the original host (Cloudflare Pages):

```
momentandmail-cloudflare/
├── README.md                  ← you are here
├── schema.sql                 ← D1 database schema (idempotent)
├── wrangler.toml.example      ← Pages project config (D1 binding + vars)
├── package.json
├── public/                    ← the static site (Pages output dir)
│   ├── index.html             ← the fixed site, wired to the API
│   ├── _headers               ← security headers incl. CSP
│   ├── robots.txt
│   └── sitemap.xml
├── functions/                 ← Cloudflare Pages Functions (the API)
│   └── api/
│       ├── health.js                GET  capability probe
│       ├── keys/verify.js           POST unlock-key verification (1 key = 1 device)
│       ├── cards.js                 GET/POST saved-card sync (optional, off by default)
│       ├── reminders.js             POST reminder signup (double opt-in)
│       ├── reminders/confirm.js     GET  confirm link from the email
│       ├── reminders/unsubscribe.js GET  unsubscribe link
│       ├── webhooks/gumroad.js      POST sale + refund events
│       ├── webhooks/kofi.js         POST shop-order events
│       └── admin/
│           ├── keys.js              GET list / POST create keys
│           ├── keys/[key].js        POST revoke | reactivate | unbind | resend
│           ├── reminders.js         GET list / POST send-due (cron target)
│           └── stats.js             GET operations snapshot
├── src/                       ← shared modules (schema, db, email, webhooks,
│                                 rate limiting, key generation, http helpers)
├── cron-worker/               ← separate Worker with a daily Cron Trigger
│                                 that triggers reminder emails
└── local-preview/             ← run + test the whole backend with plain Node
    ├── server.mjs              (no Cloudflare account needed)
    └── test-api.sh             (42-assertion test suite)
```

## What is real and what is not

Everything in this package is real, working code — the same code was
tested end-to-end during the rebuild (42/42 API assertions passing,
plus browser tests of the card maker, unlock flow, cart sync, reminder
signup and downloads).

What the package **cannot** do by itself, because only you hold these
accounts — each is called out in the deploy steps below:

| Needed for | Only you can provide |
|---|---|
| The live database | Your Cloudflare account → D1 database |
| Automatic key issue on purchase | Gumroad webhook configuration in your Gumroad product settings |
| Ko-fi order keys | Ko-fi webhook configuration (Ko-fi never sends the buyer's email — see "Ko-fi reality check") |
| Key/reminder emails | A Resend account + API key + verified sending domain |
| Daily reminder emails | Deploying `cron-worker/` (one `wrangler deploy`) |
| Admin API access | Choosing a strong `ADMIN_TOKEN` secret |

Until you complete those steps, the site still works: the frontend
probes `/api/health` and **honestly falls back** to local-preview mode
(local-only key check, original mailto reminder flow). No screen ever
claims server verification is connected when it is not.

---

## Deploy steps (exact)

### 1. Requirements

- A Cloudflare account (the one that owns `momentandmail.pages.dev`)
- Node.js 18+ and wrangler CLI: `npm install -g wrangler`
- Log in: `wrangler login`

### 2. Create the D1 database

```bash
wrangler d1 create momentandmail-db
```

Copy the printed `database_id` into `wrangler.toml` (copy
`wrangler.toml.example` → `wrangler.toml` first, fill both
`database_id` and `preview_database_id`).

### 3. Apply the schema

```bash
wrangler d1 execute momentandmail-db --remote --file=schema.sql
wrangler d1 execute momentandmail-db --local  --file=schema.sql   # for local dev
```

(All statements are `IF NOT EXISTS` and the API also self-heals the
schema on first request, so re-running this is always safe.)

### 4. Set the secrets

Replace `<PROJECT>` with your Pages project name (the one serving
momentandmail.pages.dev):

```bash
# strong random strings, e.g.: openssl rand -hex 24
wrangler pages secret put ADMIN_TOKEN    --project-name <PROJECT>
wrangler pages secret put WEBHOOK_TOKEN  --project-name <PROJECT>

# email delivery (https://resend.com — verify a sending domain first)
wrangler pages secret put RESEND_API_KEY --project-name <PROJECT>
wrangler pages secret put RESEND_FROM    --project-name <PROJECT>
# RESEND_FROM example: Moment & Mail <no-reply@yourdomain.com>
```

Generate the tokens locally first and keep a copy — you need the same
`ADMIN_TOKEN` for the cron worker and the same `WEBHOOK_TOKEN` inside
the webhook URLs.

### 5. Deploy the site + API

From the package root:

```bash
wrangler pages deploy . --project-name <PROJECT>
```

wrangler picks up `./functions/` and `./wrangler.toml` automatically.
`public/` only replaces the home page and adds robots/sitemap/_headers —
your existing `/birthday/`, `/privacy/`, `/invoice/`… pages and image
assets are separate files and are untouched.

### 6. Point Gumroad at the webhook

In Gumroad → your Clean PNG Pass product (`/l/bbnegg`) → *Webhooks*:
add the URL

```
https://momentandmail.pages.dev/api/webhooks/gumroad?token=<WEBHOOK_TOKEN>
```

Use the same URL (with `/api/webhooks/kofi`) on Ko-fi → Settings →
*Webhooks/API* (Ko-fi webhooks are a paid-plan feature on their side;
if unavailable, skip this and issue Ko-fi keys manually — step 8).

Gumroad does not sign its webhook payloads, which is why the secret
token lives in the URL. Rotate `WEBHOOK_TOKEN` if a URL ever leaks.

### 7. Deploy the reminder cron (daily emails)

```bash
cd cron-worker
cp wrangler.toml.example wrangler.toml
wrangler secret put ADMIN_TOKEN      # same value as the Pages secret
wrangler secret put ADMIN_API_URL    # e.g. https://momentandmail.pages.dev
wrangler deploy
```

Until this is deployed, reminders are stored and confirmed but not
sent automatically — you can always trigger a batch by hand (step 8).

### 8. Smoke-test the live backend

```bash
# health (should say ok:true)
curl https://momentandmail.pages.dev/api/health

# admin snapshot (needs ADMIN_TOKEN)
curl -H "Authorization: Bearer <ADMIN_TOKEN>" \
     https://momentandmail.pages.dev/api/admin/stats

# issue a key by hand (e.g. for a Ko-fi sale you just got)
curl -X POST -H "Authorization: Bearer <ADMIN_TOKEN>" \
     -H "Content-Type: application/json" \
     -d '{"email":"buyer@example.com","note":"Ko-fi manual issue"}' \
     https://momentandmail.pages.dev/api/admin/keys

# send today's reminder emails now (cron does this daily)
curl -X POST -H "Authorization: Bearer <ADMIN_TOKEN>" \
     -H "Content-Type: application/json" -d '{"action":"send-due"}' \
     https://momentandmail.pages.dev/api/admin/reminders
```

### 9. Test the whole backend safely (optional, recommended)

Without touching production:

```bash
node local-preview/server.mjs                     # terminal 1
bash local-preview/test-api.sh http://127.0.0.1:3000   # terminal 2
```

The preview runs the *real* function code against an in-memory SQLite
and seeds one demo key (`MM-2026-PREV-DEMO-KEY1`) and one confirmed
demo reminder. It expects the default test tokens
(`ADMIN_TOKEN=preview-admin-token`, `WEBHOOK_TOKEN=preview-webhook-token`)
unless you export your own. Restart the server between full suite runs —
the rate limiter is supposed to trip after repeated runs.
**Do not** run the suite against production: it creates real keys/orders.

---

## Ko-fi reality check

Ko-fi's webhook payload does **not** include the buyer's email address.
So when a Ko-fi shop order arrives, the backend creates and stores the
key, logs an email as `skipped`, and the response tells you to deliver
it manually. In practice:

1. `curl …/api/admin/keys` → find the key with `order_ref: "kofi:<txid>"`
2. Either email it yourself, or:
   `POST /api/admin/keys/<KEY> {"action":"resend"}` after storing the
   buyer's email — or simply message the buyer through Ko-fi.

This is why the site copy already says "On Ko-fi, your unique unlock
key is sent by email" — you send it. Nothing here fakes automation
that Ko-fi does not make possible.

## Before you flip `ENABLE_SAVED_CARDS_SYNC`

The current `/privacy/` page says the card names/message/cart stay in
the visitor's own browser. The saved-cards API is therefore **off by
default**. If you want cards to sync to D1 (they survive cache clears
and can be restored on the same device):

1. Update `/privacy/` to say card text may also be stored on your
   server, tied to an anonymous device id, deletable on request.
2. Set `ENABLE_SAVED_CARDS_SYNC = "true"` in `wrangler.toml` `[vars]`
   and redeploy.

## After the backend is live, update two sentences

- `/terms/` currently says "server-side key verification is still
  being connected" — replace with a sentence saying keys are verified
  against your order records.
- The home page handles this automatically (its honest note switches
  text based on whether the API is reachable), but the terms page is
  static text only you can edit.

## Operations cheat-sheet

| Task | Command / endpoint |
|---|---|
| See all keys | `GET /api/admin/keys` |
| Revoke after refund | `POST /api/admin/keys/<KEY> {"action":"revoke"}` |
| Customer changed device | `POST /api/admin/keys/<KEY> {"action":"unbind"}` |
| Re-send a key email | `POST /api/admin/keys/<KEY> {"action":"resend"}` |
| Issue a key manually | `POST /api/admin/keys {"email":"…","note":"…"}` |
| Send due reminders now | `POST /api/admin/reminders {"action":"send-due"}` |
| System snapshot | `GET /api/admin/stats` |
| Inspect the DB directly | `wrangler d1 execute momentandmail-db --remote --command "SELECT …"` |

## Security notes

- All SQL is parameterized; all inputs are length-capped and
  control-character-stripped (`src/http.js clean()`).
- Admin + webhook auth use constant-time comparison of Bearer/URL
  tokens; webhooks fail closed without `WEBHOOK_TOKEN`.
- Rate limits (D1-backed, per IP): key verify 10/h · reminders 3/h ·
  cards 30/h · webhooks 120/h. Failed sends retry next day; no email
  is ever sent twice per year per reminder.
- Unlock keys: 16 chars from a 31-symbol alphabet (~79 bits) via
  `crypto.getRandomValues` — admin-safe generation only.
- Emails: double opt-in for reminders, one-click unsubscribe token in
  every reminder email, every attempt logged in `email_log`.
- CSP is served via `public/_headers`; it needs `unsafe-inline`
  because the site is one self-contained HTML file (no build step).
  If you later split the JS/CSS into files, tighten to hashes/nonces.

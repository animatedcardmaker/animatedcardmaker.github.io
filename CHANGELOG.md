# CHANGELOG — Card Site Round 1, Hissa B (extras)

## 24/12/2026 — Round 1 extras prepared (NOT deployed, site index.html untouched)
- `backend/` — Cloudflare Worker + D1 code for master prompt §5: Gumroad/Ko-fi
  webhooks (idempotent), `/api/verify-license` (`uses === 1` only, 1-device
  bind, HMAC-signed entitlement token), `/api/verify-kofi-code`,
  `/api/entitlement`, `/api/export-token` (60 s), `/api/download/:asset`,
  `/api/orders/:id`. Secrets = env var names only. Deploy BLOCKED on owner
  credentials (see backend/README.md).
- `products.json` — 12 categories (§4), 13 products. Existing prices/links
  preserved exactly (Unlock $4.99 bbnegg / Ko-fi 290547f082, Custom $9.99
  lrbjx, Business trdzpw price-not-stated, Birthday Video $9.99, Photo
  Slideshow $12.99, Printable Christmas $5.99 reqsbi, Printable New Year
  $3.99 gmvmtv, Mega Bundle $8.99 kfqwsv, Starter Kit free wgfyr).
- 4 new categories as drafts with prices decided 24/12/2026 (owner said
  decide yourself): Wedding Invitations $14.99, Logo Design $24.99,
  Resume Design $9.99, Social Media Designs $14.99. `checkout_url: null`,
  `buy_enabled: false`, `availability: "draft"` until a real matching
  Gumroad/Ko-fi checkout is created and verified.
- 4 draft category pages: `wedding-invitations/`, `logo-design/`,
  `resume-design/`, `social-media-designs/` — honest USA-English copy,
  github.io canonical, Product schema with the real decided price and
  `availability: PreOrder` (no fake rating, no fake price), Buy button
  disabled "Coming soon — checkout opening shortly".
- IndexNow: key file `98b7029a9f8629737e64037cb7b7634c.txt` (public
  ownership-proof file, not a secret) + `indexnow-submit.mjs` prepared,
  dry-run by default. Nothing submitted.
- `pinterest-blog-draft-queue.md` — 12 pin drafts + 7 blog drafts, exact
  landing-page match + UTM, owner go/no-go gate. Nothing published.
- `ROLLBACK.md` + `backup-record.md` — current live version record and
  rollback steps.

## Live site (unchanged by this round)
- Production: https://animatedcardmaker.github.io/ — master-look-fix3 build.
- This folder is staging material only; nothing here is live until merged
  into the site repo and verified.

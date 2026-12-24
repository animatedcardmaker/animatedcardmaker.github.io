# ROLLBACK — Animated Card Maker

Current production: **master-look-fix3** (24/12/2026),
https://animatedcardmaker.github.io/ ·
backup zip `card-site-master-look-fix3-24-12-2026.zip`.

## If a site deploy breaks production
1. **Git route (preferred):** in the site repo, `git revert <bad-commit>`
   (or `git reset --hard backup-YYYY-MM-DD-<scope>` if the tag exists),
   then push. GitHub Pages redeploys automatically; verify the live
   homepage, `#/store`, a free download and a checkout link after ~2 minutes.
2. **Zip route:** re-extract `card-site-master-look-fix3-24-12-2026.zip`
   over the repo working tree, commit as "rollback to master-look-fix3",
   push, verify as above. (The repo's `extract-site.yml` workflow also
   auto-extracts an uploaded site zip.)
3. Record what broke + the rollback commit in CHANGELOG.md before retrying.

## If the backend Worker breaks (once deployed)
- `wrangler rollback` to the previous Worker version, or
  `wrangler deployments list` + `wrangler rollback <version-id>`.
- D1 data is not rolled back by Worker rollback; schema changes need their
  own reverse migration — never drop `orders`/`licenses` (customer records).

## Draft category pages / products.json
- These are additive files. Rollback = delete the 4 folders +
  `products.json` from the repo and push; no existing page depends on them.
- IndexNow key file removal stops future submissions; already-submitted
  URLs are unaffected (submission ≠ indexing).

## Never rollback/delete
- Products, designs, customer records, purchase history, license records.
- Existing prices/checkout links (bbnegg, lrbjx, trdzpw, reqsbi, gmvmtv,
  kfqwsv, wgfyr, Ko-fi 290547f082).

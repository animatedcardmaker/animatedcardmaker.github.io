// POST /api/webhooks/kofi?token=<WEBHOOK_TOKEN>
//
// Ko-fi webhook receiver. Ko-fi posts JSON where the real payload
// is nested inside a "data" field as a JSON *string*; both that and
// a direct JSON object are accepted. Ko-fi has no payload
// signature, so access is protected by the secret token in the URL
// (configure in Ko-fi → Settings → Webhooks/API).
//
// Honest limitations (documented in the README):
//  - Ko-fi webhooks carry no buyer email, so a key created from a
//    Ko-fi order must be delivered to the buyer manually via the
//    admin API (or Ko-fi's own message system).
//  - Only "Shop Order" events map to products (by amount in USD:
//    ~$4.99 → Clean PNG Pass, ~$9.99 → custom card). Donations are
//    recorded for audit but never issue keys.
//  - For full reliability the owner can issue keys manually for any
//    Ko-fi sale via POST /api/admin/keys.

import { ensureSchema } from '../../../src/db.js';
import { json, checkWebhookToken, clientIp, clean, baseFrom } from '../../../src/http.js';
import { checkRate } from '../../../src/ratelimit.js';
import { processSale, recordOrder } from '../../../src/webhooks.js';

export async function onRequestPost(ctx) {
  const { request, env } = ctx;
  if (!checkWebhookToken(request, env)) return json(401, { ok: false, error: 'unauthorized' });
  try { await ensureSchema(env); } catch (e) { return json(503, { ok: false, error: 'database_unavailable' }); }
  if (!await checkRate(env.DB, 'webhook-kofi', clientIp(request), 120, 3600)) {
    return json(429, { ok: false, error: 'rate_limited' });
  }

  let body = null;
  try { body = await request.json(); } catch (e) { body = null; }
  let d = body;
  if (body && typeof body.data === 'string') {
    try { d = JSON.parse(body.data); } catch (e) { d = null; }
  }
  if (!d || typeof d !== 'object') return json(400, { ok: false, error: 'bad_payload' });

  const txid = String(d.kofi_transaction_id || d.message_id || '').trim();
  if (!txid) return json(400, { ok: false, error: 'missing_transaction_id' });
  const orderRef = 'kofi:' + txid;

  const type = String(d.type || '').toLowerCase();
  const amount = parseFloat(d.amount);
  const currency = clean(d.currency, 8).toUpperCase();
  const raw = JSON.stringify(d).slice(0, 8000);

  if (type !== 'shop order') {
    await recordOrder(env, { provider: 'kofi', orderRef, product: 'kofi-other', amountCents: Number.isFinite(amount) ? Math.round(amount * 100) : null, currency, raw, status: 'recorded' });
    return json(200, { ok: true, action: 'recorded', note: 'non-shop-order Ko-fi events do not issue keys' });
  }

  let product = null;
  if (currency === 'USD' && Number.isFinite(amount)) {
    if (amount >= 4.98 && amount < 9.98) product = 'clean-png-pass';
    else if (amount >= 9.98 && amount < 15) product = 'custom-card';
  }
  if (!product) {
    await recordOrder(env, { provider: 'kofi', orderRef, product: 'kofi-other', amountCents: Number.isFinite(amount) ? Math.round(amount * 100) : null, currency, raw, status: 'recorded' });
    return json(200, { ok: true, action: 'ignored', reason: 'amount_not_mapped' });
  }

  const result = await processSale(env, {
    provider: 'kofi',
    orderRef,
    product,
    amountCents: Math.round(amount * 100),
    currency,
    buyerEmail: null, // Ko-fi webhooks do not include the buyer's email
    raw,
    base: baseFrom(request, env),
  });
  return json(200, result);
}

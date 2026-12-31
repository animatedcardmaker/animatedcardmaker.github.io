// POST /api/webhooks/gumroad?token=<WEBHOOK_TOKEN>
//
// Gumroad webhook receiver. Gumroad does not sign its webhook
// payloads, so access is protected by the secret token in the URL
// (configure the URL in Gumroad → Product → Webhooks).
//
// Accepted payloads: urlencoded form data (real events) or JSON.
// Product mapping by permalink key: bbnegg → clean-png-pass,
// lrbjx → custom-card. Refunds/disputes revoke the order's keys.
// Idempotent: replays never create a second key. The key itself is
// never included in the response body.

import { ensureSchema } from '../../../src/db.js';
import { json, checkWebhookToken, clientIp, clean, baseFrom } from '../../../src/http.js';
import { checkRate } from '../../../src/ratelimit.js';
import { processSale, revokeForOrder, recordOrder } from '../../../src/webhooks.js';

export async function onRequestPost(ctx) {
  const { request, env } = ctx;
  if (!checkWebhookToken(request, env)) return json(401, { ok: false, error: 'unauthorized' });
  try { await ensureSchema(env); } catch (e) { return json(503, { ok: false, error: 'database_unavailable' }); }
  if (!await checkRate(env.DB, 'webhook-gumroad', clientIp(request), 120, 3600)) {
    return json(429, { ok: false, error: 'rate_limited' });
  }

  const ct = (request.headers.get('content-type') || '').toLowerCase();
  let p = {};
  try {
    if (ct.includes('application/json')) {
      p = await request.json();
    } else {
      const f = await request.formData();
      p = {};
      for (const [k, v] of f.entries()) p[k] = v;
    }
  } catch (e) { p = {}; }

  // Gumroad "ping" test event — acknowledge, do nothing.
  if (!p || typeof p !== 'object' || !Object.keys(p).length || p.ping === true || String(p.ping) === 'true') {
    return json(200, { ok: true, ping: true });
  }

  const orderRef = String(p.sale_id || p.order_id || '').trim();
  if (!orderRef) return json(400, { ok: false, error: 'missing_order_id' });

  const slug = String(
    p.permalink_key ||
    (String(p.product_permalink || '').match(/\/l\/([A-Za-z0-9]+)/) || [])[1] ||
    ''
  ).toLowerCase();
  const product = slug === 'bbnegg' ? 'clean-png-pass' : slug === 'lrbjx' ? 'custom-card' : null;

  const raw = JSON.stringify(p).slice(0, 8000);
  const refunded = p.refunded === true || String(p.refunded) === 'true' ||
                   p.disputed === true || String(p.disputed) === 'true';

  if (refunded) {
    await revokeForOrder(env, 'gumroad', orderRef, raw);
    return json(200, { ok: true, action: 'revoked' });
  }

  if (!product) {
    // Record unknown products for audit, answer 200 so Gumroad stops retrying.
    await recordOrder(env, { provider: 'gumroad', orderRef, product: 'unknown:' + (slug || 'nopermalink'), raw, status: 'recorded' });
    return json(200, { ok: true, action: 'ignored', reason: 'unknown_product' });
  }

  const amountCents = parseInt(p.price, 10) || 0; // Gumroad sends price in cents
  const result = await processSale(env, {
    provider: 'gumroad',
    orderRef,
    product,
    amountCents,
    currency: clean(p.currency, 8) || 'USD',
    buyerEmail: clean(p.email, 254) || null,
    raw,
    base: baseFrom(request, env),
  });
  return json(200, result);
}

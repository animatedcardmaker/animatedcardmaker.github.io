import { generateUnlockKey } from './keys.js';
import { sendEmail, logEmail } from './email.js';
import { keyDeliveryEmail } from './email.js';

// Shared sale-processing logic for the Gumroad and Ko-fi webhooks.
//
// Guarantees:
//  - idempotent: replays of the same order never create a second key
//  - a refund/dispute revokes every key linked to the order
//  - the unlock key is NEVER echoed in the webhook response body
//    (provider dashboards/logs would otherwise store it)
//  - unknown products are still recorded in `orders` for audit

export async function recordOrder(env, sale) {
  try {
    await env.DB.prepare(
      'INSERT INTO orders (provider, order_ref, product, amount_cents, currency, buyer_email, status, raw_payload) ' +
      'VALUES (?,?,?,?,?,?,?,?)'
    ).bind(
      sale.provider, sale.orderRef, sale.product,
      sale.amountCents ?? null, sale.currency || null,
      sale.buyerEmail || null, sale.status || 'paid', sale.raw || null
    ).run();
    return true;
  } catch (e) {
    // UNIQUE constraint violation => already recorded (webhook replay)
    return false;
  }
}

export async function processSale(env, sale) {
  // sale = { provider, orderRef, product, amountCents, currency, buyerEmail, raw, base }
  const isNew = !(await env.DB.prepare('SELECT id FROM orders WHERE provider=? AND order_ref=?')
    .bind(sale.provider, sale.orderRef).first());
  if (isNew) await recordOrder(env, sale);

  if (sale.product !== 'clean-png-pass') {
    return { ok: true, action: 'order_recorded' };
  }

  let keyRow = await env.DB.prepare(
    'SELECT key, status, buyer_email FROM unlock_keys WHERE order_ref=? ORDER BY id DESC LIMIT 1'
  ).bind(sale.orderRef).first();

  let created = false;
  if (!keyRow) {
    const key = generateUnlockKey();
    await env.DB.prepare(
      'INSERT INTO unlock_keys (key, order_ref, buyer_email, product, status, note) VALUES (?,?,?,?,?,?)'
    ).bind(key, sale.orderRef, sale.buyerEmail || null, 'clean-png-pass', 'active',
      'issued by ' + sale.provider + ' webhook').run();
    keyRow = { key, status: 'active', buyer_email: sale.buyerEmail || null };
    created = true;
  }

  if (keyRow.status !== 'active') {
    return { ok: true, action: 'key_not_active' };
  }

  if (keyRow.buyer_email) {
    const tpl = keyDeliveryEmail(sale.base || '', keyRow.key);
    const sent = await sendEmail(env, { to: keyRow.buyer_email, subject: tpl.subject, html: tpl.html });
    return { ok: true, action: created ? 'issued' : 'resent', emailSent: sent.ok };
  }

  // Ko-fi does not include the buyer's email in its webhook payload.
  // The key exists and is active; the owner delivers it manually via
  // the admin API. This limitation is stated in the README.
  await logEmail(env, {
    to: null,
    subject: 'unlock key ' + sale.orderRef,
    status: 'skipped',
    detail: 'no buyer email from ' + sale.provider + ' — deliver key manually via admin API',
  });
  return { ok: true, action: created ? 'issued' : 'replayed', emailSent: false, note: 'no buyer email on file — deliver key manually via admin API' };
}

export async function revokeForOrder(env, provider, orderRef, raw) {
  const existing = await env.DB.prepare('SELECT id FROM orders WHERE provider=? AND order_ref=?')
    .bind(provider, orderRef).first();
  if (!existing) {
    try {
      await env.DB.prepare(
        'INSERT INTO orders (provider, order_ref, product, status, raw_payload) VALUES (?,?,?,?,?)'
      ).bind(provider, orderRef, 'unknown', 'refunded', raw).run();
    } catch (e) { /* already there */ }
  } else {
    try {
      await env.DB.prepare("UPDATE orders SET status='refunded', raw_payload=? WHERE id=?")
        .bind(raw, existing.id).run();
    } catch (e) { /* ignore */ }
  }
  await env.DB.prepare("UPDATE unlock_keys SET status='revoked' WHERE order_ref=?")
    .bind(orderRef).run();
}

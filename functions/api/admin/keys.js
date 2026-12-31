// /api/admin/keys — admin-only key management (Bearer ADMIN_TOKEN).
//
// GET  /api/admin/keys?status=all|active|revoked&limit=100
//      → list keys (key, buyer email, status, device, note, order)
// POST /api/admin/keys {email?, product?, note?, sendEmail?}
//      → generate a key by hand (e.g. for a Ko-fi sale, support case
//        or giveaway). If an email is provided the key delivery
//        email is sent unless sendEmail is explicitly false.
//
// Only the owner holds ADMIN_TOKEN; it is a Pages secret.

import { ensureSchema } from '../../../src/db.js';
import { json, requireAdmin, readJson, clean, baseFrom } from '../../../src/http.js';
import { generateUnlockKey } from '../../../src/keys.js';
import { sendEmail } from '../../../src/email.js';
import { keyDeliveryEmail } from '../../../src/email.js';

export async function onRequestGet(ctx) {
  const { request, env } = ctx;
  if (!await requireAdmin(request, env)) return json(401, { ok: false, error: 'unauthorized' });
  try { await ensureSchema(env); } catch (e) { return json(503, { ok: false, error: 'database_unavailable' }); }

  const q = new URL(request.url).searchParams;
  const status = ['all', 'active', 'revoked'].includes(q.get('status') || 'all') ? q.get('status') : 'all';
  let limit = parseInt(q.get('limit') || '100', 10);
  if (!(limit >= 1 && limit <= 200)) limit = 100;

  const where = status === 'active' ? "WHERE status='active'" : status === 'revoked' ? "WHERE status='revoked'" : '';
  const rows = await env.DB.prepare(
    'SELECT key, order_ref, buyer_email, product, status, device_id, note, created_at FROM unlock_keys ' +
    where + ' ORDER BY id DESC LIMIT ?'
  ).bind(limit).all();
  return json(200, { ok: true, keys: rows.results || [] });
}

export async function onRequestPost(ctx) {
  const { request, env } = ctx;
  if (!await requireAdmin(request, env)) return json(401, { ok: false, error: 'unauthorized' });
  try { await ensureSchema(env); } catch (e) { return json(503, { ok: false, error: 'database_unavailable' }); }

  const body = await readJson(request);
  if (!body) return json(400, { ok: false, error: 'bad_request' });
  const email = clean(body.email, 254).toLowerCase() || null;
  const product = ['clean-png-pass', 'custom-card'].includes(body.product) ? body.product : 'clean-png-pass';
  const note = clean(body.note, 200) || 'issued via admin API';
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return json(422, { ok: false, error: 'invalid_email' });

  const key = generateUnlockKey();
  await env.DB.prepare(
    "INSERT INTO unlock_keys (key, order_ref, buyer_email, product, status, note) VALUES (?,?,?,?,'active',?)"
  ).bind(key, null, email, product, note).run();

  let emailSent = false;
  if (email && body.sendEmail !== false) {
    const tpl = keyDeliveryEmail(baseFrom(request, env), key);
    const sent = await sendEmail(env, { to: email, subject: tpl.subject, html: tpl.html });
    emailSent = sent.ok && !sent.skipped;
  }
  return json(200, { ok: true, key, emailSent });
}

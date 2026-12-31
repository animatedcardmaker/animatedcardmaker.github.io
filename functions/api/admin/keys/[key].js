// POST /api/admin/keys/<KEY>  (Bearer ADMIN_TOKEN)
// Body: { action: 'revoke' | 'reactivate' | 'unbind' | 'resend' }
//
//  revoke      — key no longer works (refund, chargeback, abuse)
//  reactivate  — undo a revoke
//  unbind      — detach the linked device (support case: user got a
//                new phone/PC); the next device to verify owns the key
//  resend      — re-send the key delivery email to the buyer on file

import { ensureSchema } from '../../../../src/db.js';
import { json, requireAdmin, readJson, baseFrom } from '../../../../src/http.js';
import { sendEmail } from '../../../../src/email.js';
import { keyDeliveryEmail } from '../../../../src/email.js';

export async function onRequestPost(ctx) {
  const { request, env, params } = ctx;
  if (!await requireAdmin(request, env)) return json(401, { ok: false, error: 'unauthorized' });
  try { await ensureSchema(env); } catch (e) { return json(503, { ok: false, error: 'database_unavailable' }); }

  const key = String(params.key || '').trim().toUpperCase();
  if (!/^MM-[A-Z0-9]{4}(-[A-Z0-9]{4}){3}$/.test(key)) return json(400, { ok: false, error: 'invalid_key' });

  const body = await readJson(request);
  const action = body && body.action;
  if (!['revoke', 'reactivate', 'unbind', 'resend'].includes(action)) {
    return json(400, { ok: false, error: 'unknown_action' });
  }

  const row = await env.DB.prepare('SELECT id, status, buyer_email FROM unlock_keys WHERE key=?')
    .bind(key).first();
  if (!row) return json(404, { ok: false, error: 'not_found' });

  if (action === 'revoke') {
    await env.DB.prepare("UPDATE unlock_keys SET status='revoked' WHERE id=?").bind(row.id).run();
    return json(200, { ok: true, action: 'revoked' });
  }
  if (action === 'reactivate') {
    await env.DB.prepare("UPDATE unlock_keys SET status='active' WHERE id=?").bind(row.id).run();
    return json(200, { ok: true, action: 'reactivated' });
  }
  if (action === 'unbind') {
    await env.DB.prepare('UPDATE unlock_keys SET device_id=NULL, device_bound_at=NULL WHERE id=?')
      .bind(row.id).run();
    return json(200, { ok: true, action: 'unbound' });
  }
  // resend
  if (!row.buyer_email) return json(400, { ok: false, error: 'no_buyer_email' });
  const tpl = keyDeliveryEmail(baseFrom(request, env), key);
  const sent = await sendEmail(env, { to: row.buyer_email, subject: tpl.subject, html: tpl.html });
  return json(200, { ok: true, action: 'resent', emailSent: sent.ok && !sent.skipped });
}

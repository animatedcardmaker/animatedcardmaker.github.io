// POST /api/keys/verify — server-side unlock key verification.
//
// Body: { key: "MM-XXXX-XXXX-XXXX-XXXX", deviceId: "dev-..." }
// Responses:
//   200 {ok:true, bound:true}   — key valid, device linked on first use
//   200 {ok:true, bound:false}  — key valid, device already linked
//   403 {ok:false, error:'revoked'|'device_mismatch'}
//   404 {ok:false, error:'not_found'}   (also for malformed keys — no format oracle)
//   400 {ok:false, error:'bad_request'}
//   429 {ok:false, error:'rate_limited'}
//
// "One key, one device": the first device that successfully verifies
// a key owns it; every other device gets device_mismatch until an
// admin unbinds it (support case: user replaced their phone/PC).

import { ensureSchema } from '../../../src/db.js';
import { json, clientIp } from '../../../src/http.js';
import { checkRate } from '../../../src/ratelimit.js';

export async function onRequestPost(ctx) {
  const { request, env } = ctx;
  try { await ensureSchema(env); } catch (e) { return json(503, { ok: false, error: 'database_unavailable' }); }

  if (!await checkRate(env.DB, 'verify-key', clientIp(request), 10, 3600)) {
    return json(429, { ok: false, error: 'rate_limited' });
  }

  let body;
  try { body = await request.json(); } catch (e) { return json(400, { ok: false, error: 'bad_request' }); }

  const key = String((body && body.key) || '').trim().toUpperCase();
  const deviceId = String((body && body.deviceId) || '');
  if (!/^MM-[A-Z0-9]{4}(-[A-Z0-9]{4}){3}$/.test(key)) return json(404, { ok: false, error: 'not_found' });
  if (!/^[A-Za-z0-9-]{8,64}$/.test(deviceId)) return json(400, { ok: false, error: 'bad_request' });

  const row = await env.DB.prepare('SELECT id, status, device_id FROM unlock_keys WHERE key=?')
    .bind(key).first();
  if (!row) return json(404, { ok: false, error: 'not_found' });
  if (row.status === 'revoked') return json(403, { ok: false, error: 'revoked' });
  if (row.device_id && row.device_id !== deviceId) {
    return json(403, { ok: false, error: 'device_mismatch' });
  }

  if (!row.device_id) {
    await env.DB.prepare("UPDATE unlock_keys SET device_id=?, device_bound_at=datetime('now') WHERE id=? AND device_id IS NULL")
      .bind(deviceId, row.id).run();
    return json(200, { ok: true, bound: true });
  }
  return json(200, { ok: true, bound: false });
}

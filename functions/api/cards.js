// /api/cards — optional server-side sync of saved cards.
//
// DISABLED unless the Pages var ENABLE_SAVED_CARDS_SYNC === 'true'.
// The current privacy policy says card text stays in the visitor's
// browser, so the owner must flip this flag AND update /privacy/
// before enabling it (documented in the README).
//
// GET  /api/cards?clientId=...  → {ok:true, cards:[...]}
// POST /api/cards {clientId, cards:[...]}  → replace-all sync (max 50)

import { ensureSchema } from '../../src/db.js';
import { json, clientIp, readJson, clean } from '../../src/http.js';
import { checkRate } from '../../src/ratelimit.js';

const MAX_CARDS = 50;
const SIZES = [
  'WhatsApp — 1080 × 1350',
  'Instagram — 1080 × 1080',
  'Story — 1080 × 1920',
  'Print 5 × 7 inch — 1500 × 2100',
];

function validClientId(id) {
  return /^[A-Za-z0-9-]{8,64}$/.test(String(id || ''));
}

export async function onRequestGet(ctx) {
  const { request, env } = ctx;
  try { await ensureSchema(env); } catch (e) { return json(503, { ok: false, error: 'database_unavailable' }); }
  if (env.ENABLE_SAVED_CARDS_SYNC !== 'true') return json(404, { ok: false, error: 'not_enabled' });
  if (!await checkRate(env.DB, 'cards-get', clientIp(request), 60, 3600)) {
    return json(429, { ok: false, error: 'rate_limited' });
  }
  const clientId = clean(new URL(request.url).searchParams.get('clientId') || '', 64);
  if (!validClientId(clientId)) return json(400, { ok: false, error: 'bad_request' });
  const rows = await env.DB.prepare(
    'SELECT occasion, to_name, from_name, message, size FROM saved_cards WHERE client_id=? ORDER BY id'
  ).bind(clientId).all();
  return json(200, { ok: true, cards: rows.results || [] });
}

export async function onRequestPost(ctx) {
  const { request, env } = ctx;
  try { await ensureSchema(env); } catch (e) { return json(503, { ok: false, error: 'database_unavailable' }); }
  if (env.ENABLE_SAVED_CARDS_SYNC !== 'true') return json(404, { ok: false, error: 'not_enabled' });
  if (!await checkRate(env.DB, 'cards-post', clientIp(request), 30, 3600)) {
    return json(429, { ok: false, error: 'rate_limited' });
  }
  const body = await readJson(request);
  if (!body || !validClientId(body.clientId)) return json(400, { ok: false, error: 'bad_request' });
  const raw = Array.isArray(body.cards) ? body.cards.slice(0, MAX_CARDS) : [];
  const parsed = raw.map((c) => ({
    occasion: clean(c && c.occasion, 40) || 'Card',
    to: clean(c && c.to, 28),
    from: clean(c && c.from, 28),
    message: clean(c && c.message, 180),
    size: SIZES.indexOf(c && c.size) >= 0 ? c.size : SIZES[0],
  }));
  await env.DB.prepare('DELETE FROM saved_cards WHERE client_id=?').bind(body.clientId).run();
  for (const c of parsed) {
    await env.DB.prepare(
      'INSERT INTO saved_cards (client_id, occasion, to_name, from_name, message, size) VALUES (?,?,?,?,?,?)'
    ).bind(body.clientId, c.occasion, c.to, c.from, c.message, c.size).run();
  }
  return json(200, { ok: true, saved: parsed.length });
}

// GET /api/admin/stats (Bearer ADMIN_TOKEN) — small operations
// snapshot so the owner can see the system is alive without a
// database console: order counts, key counts, reminder counts,
// saved-card count and the last 20 email attempts.

import { ensureSchema } from '../../../src/db.js';
import { json, requireAdmin } from '../../../src/http.js';

export async function onRequestGet(ctx) {
  const { request, env } = ctx;
  if (!await requireAdmin(request, env)) return json(401, { ok: false, error: 'unauthorized' });
  try { await ensureSchema(env); } catch (e) { return json(503, { ok: false, error: 'database_unavailable' }); }

  const one = async (sql) => (await env.DB.prepare(sql).first()) || {};
  const all = async (sql) => {
    const r = await env.DB.prepare(sql).all();
    return r.results || [];
  };

  const ordersTotal = (await one('SELECT COUNT(*) AS n FROM orders')).n || 0;
  const ordersGumroad = (await one("SELECT COUNT(*) AS n FROM orders WHERE provider='gumroad'")).n || 0;
  const ordersKofi = (await one("SELECT COUNT(*) AS n FROM orders WHERE provider='kofi'")).n || 0;
  const keysTotal = (await one('SELECT COUNT(*) AS n FROM unlock_keys')).n || 0;
  const keysActive = (await one("SELECT COUNT(*) AS n FROM unlock_keys WHERE status='active'")).n || 0;
  const keysRevoked = (await one("SELECT COUNT(*) AS n FROM unlock_keys WHERE status='revoked'")).n || 0;
  const keysBound = (await one('SELECT COUNT(*) AS n FROM unlock_keys WHERE device_id IS NOT NULL')).n || 0;
  const remindersTotal = (await one('SELECT COUNT(*) AS n FROM reminders')).n || 0;
  const remindersConfirmed = (await one("SELECT COUNT(*) AS n FROM reminders WHERE status='confirmed'")).n || 0;
  const remindersPending = (await one("SELECT COUNT(*) AS n FROM reminders WHERE status='pending'")).n || 0;
  const cards = (await one('SELECT COUNT(*) AS n FROM saved_cards')).n || 0;
  const recentEmails = await all('SELECT id, to_email, template, status, detail, created_at FROM email_log ORDER BY id DESC LIMIT 20');

  return json(200, {
    ok: true,
    orders: { total: ordersTotal, gumroad: ordersGumroad, kofi: ordersKofi },
    keys: { total: keysTotal, active: keysActive, revoked: keysRevoked, boundToDevices: keysBound },
    reminders: { total: remindersTotal, confirmed: remindersConfirmed, pending: remindersPending },
    savedCards: cards,
    recentEmails,
  });
}

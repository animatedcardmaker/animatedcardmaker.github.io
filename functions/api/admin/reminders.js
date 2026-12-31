// /api/admin/reminders — admin-only reminder operations (Bearer ADMIN_TOKEN).
//
// GET  /api/admin/reminders            → list signups incl. confirm/unsub tokens
// POST /api/admin/reminders {action:'send-due'}
//        → send today's due reminder emails (one per confirmed signup
//          per UTC year). This is the endpoint the daily cron Worker
//          calls; it can also be invoked by hand at any time.
//          REMINDER_LEAD_DAYS (0..7) widens the window to "today or
//          the next N days" if the owner wants early warnings.

import { ensureSchema } from '../../../src/db.js';
import { json, requireAdmin, readJson, baseFrom } from '../../../src/http.js';
import { sendEmail } from '../../../src/email.js';
import { reminderEmail } from '../../../src/email.js';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'];

export async function onRequestGet(ctx) {
  const { request, env } = ctx;
  if (!await requireAdmin(request, env)) return json(401, { ok: false, error: 'unauthorized' });
  try { await ensureSchema(env); } catch (e) { return json(503, { ok: false, error: 'database_unavailable' }); }
  const rows = await env.DB.prepare(
    'SELECT id, email, display_name, month, day, status, confirm_token, unsubscribe_token, last_sent_year, created_at ' +
    'FROM reminders ORDER BY id DESC LIMIT 200'
  ).all();
  return json(200, { ok: true, reminders: rows.results || [] });
}

export async function onRequestPost(ctx) {
  const { request, env } = ctx;
  if (!await requireAdmin(request, env)) return json(401, { ok: false, error: 'unauthorized' });
  try { await ensureSchema(env); } catch (e) { return json(503, { ok: false, error: 'database_unavailable' }); }

  const body = await readJson(request);
  if (!body || body.action !== 'send-due') {
    return json(400, { ok: false, error: 'unknown_action' });
  }

  const lead = Math.max(0, Math.min(7, parseInt(env.REMINDER_LEAD_DAYS || '0', 10) || 0));
  const targets = new Set();
  for (let o = 0; o <= lead; o++) {
    const d = new Date(Date.now() + o * 86400000);
    targets.add((d.getUTCMonth() + 1) + '-' + d.getUTCDate());
  }
  const year = new Date().getUTCFullYear();
  const base = baseFrom(request, env);

  const rows = await env.DB.prepare(
    "SELECT id, email, display_name, month, day, unsubscribe_token, last_sent_year FROM reminders WHERE status='confirmed'"
  ).all();
  const all = rows.results || [];

  let due = 0, attempted = 0, sent = 0, skipped = 0;
  for (const r of all) {
    if (!targets.has(r.month + '-' + r.day)) continue;
    due++;
    if (r.last_sent_year === year) continue; // already sent this year
    attempted++;
    const tpl = reminderEmail(base, r.display_name, MONTHS[r.month - 1] || String(r.month), r.day,
      base + '/api/reminders/unsubscribe?token=' + r.unsubscribe_token);
    const res = await sendEmail(env, { to: r.email, subject: tpl.subject, html: tpl.html });
    if (res.ok && !res.skipped) {
      sent++;
      await env.DB.prepare("UPDATE reminders SET last_sent_year=?, last_sent_at=datetime('now') WHERE id=?")
        .bind(year, r.id).run();
    } else {
      skipped++; // no email provider configured or send failed — retried next run
    }
  }
  return json(200, { ok: true, due, attempted, sent, emailFailedOrSkipped: skipped });
}

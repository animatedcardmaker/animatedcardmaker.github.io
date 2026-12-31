// POST /api/reminders — birthday reminder signup (double opt-in).
//
// Body: { email, month, day, name? }
// The signup is stored as status='pending' and a confirmation email
// with a unique 32-hex token is sent. Only clicking that link
// (GET /api/reminders/confirm?token=...) activates the reminder, so
// nobody can sign someone else's address up for recurring email.
//
// Response always states honestly whether the email actually went
// out (emailSent:false when no email provider is configured).

import { ensureSchema } from '../../src/db.js';
import { json, clientIp, readJson, clean, randomToken, baseFrom } from '../../src/http.js';
import { checkRate } from '../../src/ratelimit.js';
import { sendEmail, reminderConfirmEmail } from '../../src/email.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export async function onRequestPost(ctx) {
  const { request, env } = ctx;
  try { await ensureSchema(env); } catch (e) { return json(503, { ok: false, error: 'database_unavailable' }); }
  if (!await checkRate(env.DB, 'reminders', clientIp(request), 3, 3600)) {
    return json(429, { ok: false, error: 'rate_limited' });
  }
  const body = await readJson(request);
  if (!body) return json(400, { ok: false, error: 'bad_request' });

  const email = clean(body.email, 254).toLowerCase();
  const name = clean(body.name, 80);
  const month = parseInt(body.month, 10);
  const day = parseInt(body.day, 10);
  if (!EMAIL_RE.test(email) || email.length > 254) return json(422, { ok: false, error: 'invalid_email' });
  if (!(month >= 1 && month <= 12) || !(day >= 1 && day <= 31)) return json(422, { ok: false, error: 'invalid_date' });

  const confirmToken = randomToken(16);
  const unsubToken = randomToken(16);
  await env.DB.prepare(
    'INSERT INTO reminders (email, display_name, month, day, status, confirm_token, unsubscribe_token) ' +
    "VALUES (?,?,?,?,'pending',?,?)"
  ).bind(email, name || null, month, day, confirmToken, unsubToken).run();

  const base = baseFrom(request, env);
  const link = base + '/api/reminders/confirm?token=' + confirmToken;
  const tpl = reminderConfirmEmail(base, name, link);
  const sent = await sendEmail(env, { to: email, subject: tpl.subject, html: tpl.html });

  return json(200, { ok: true, status: 'pending_confirmation', emailSent: sent.ok && !sent.skipped });
}

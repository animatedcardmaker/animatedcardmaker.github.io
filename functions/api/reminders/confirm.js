// GET /api/reminders/confirm?token=<32-hex> — activates a reminder
// signup (the link arrives in the confirmation email).

import { ensureSchema } from '../../../src/db.js';
import { html } from '../../../src/http.js';

function page(title, msg, ok) {
  const color = ok ? '#14603b' : '#8b1a1a';
  return '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<title>' + title + ' — Moment &amp; Mail</title>' +
    '<style>body{font-family:system-ui,Arial,sans-serif;background:#fff8ec;color:#16264a;display:grid;place-items:center;min-height:100vh;margin:0}' +
    '.card{background:#fff;border:1px solid #ead9bd;border-radius:22px;padding:40px;max-width:460px;text-align:center;box-shadow:0 18px 40px rgba(22,38,74,.12)}' +
    'h1{font-family:Georgia,serif;font-size:26px;margin:0 0 10px;color:' + color + '}p{line-height:1.6;color:#3d4a68}' +
    'a{display:inline-block;margin-top:16px;background:#e4572e;color:#fff;text-decoration:none;font-weight:bold;border-radius:999px;padding:13px 24px}</style></head>' +
    '<body><div class="card"><h1>' + title + '</h1><p>' + msg + '</p>' +
    '<a href="/">Back to Moment &amp; Mail</a></div></body></html>';
}

export async function onRequestGet(ctx) {
  const { request, env } = ctx;
  try { await ensureSchema(env); } catch (e) {
    return html(503, page('Service unavailable', 'The database is not responding. Please try again later.', false));
  }
  const token = new URL(request.url).searchParams.get('token') || '';
  if (!/^[a-f0-9]{32}$/.test(token)) {
    return html(400, page('Invalid link', 'This confirmation link is not valid.', false));
  }
  const row = await env.DB.prepare('SELECT id, status FROM reminders WHERE confirm_token=?')
    .bind(token).first();
  if (!row) {
    return html(404, page('Link not found', 'We could not find this reminder request — it may have expired or already been handled.', false));
  }
  if (row.status === 'unsubscribed') {
    return html(200, page('Already unsubscribed', 'This address is unsubscribed, so the reminder stays off.', true));
  }
  if (row.status === 'confirmed') {
    return html(200, page('Already confirmed', 'This reminder is already active — nothing more to do.', true));
  }
  await env.DB.prepare("UPDATE reminders SET status='confirmed' WHERE id=?").bind(row.id).run();
  return html(200, page('Reminder confirmed', 'Thank you — your reminder is active. You will get an email on the birthday date you entered. You can unsubscribe anytime from that email.', true));
}

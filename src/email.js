import { escapeHtml } from './http.js';

// Email sending via Resend (https://resend.com).
// The owner must provide RESEND_API_KEY + RESEND_FROM as Pages
// secrets and verify a sending domain in their Resend account.
// If the key is missing, every send is honestly logged as
// 'skipped' in email_log and the API tells the frontend that no
// email went out — nothing is faked.

export async function sendEmail(env, { to, subject, html }) {
  const key = env.RESEND_API_KEY;
  const from = env.RESEND_FROM || 'Moment & Mail <onboarding@resend.dev>';
  if (!key) {
    await logEmail(env, { to, subject, status: 'skipped', detail: 'RESEND_API_KEY not configured' });
    return { ok: false, skipped: true };
  }
  try {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { 'Authorization': 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from, to: [to], subject, html }),
    });
    if (r.ok) {
      await logEmail(env, { to, subject, status: 'sent' });
      return { ok: true };
    }
    const t = (await r.text()).slice(0, 300);
    await logEmail(env, { to, subject, status: 'failed', detail: t });
    return { ok: false };
  } catch (e) {
    await logEmail(env, { to, subject, status: 'failed', detail: String(e).slice(0, 300) });
    return { ok: false };
  }
}

export async function logEmail(env, { to, subject, status, detail }) {
  try {
    await env.DB.prepare('INSERT INTO email_log (to_email, template, status, detail) VALUES (?,?,?,?)')
      .bind(to || null, String(subject || 'email').slice(0, 120), status, detail || null)
      .run();
  } catch (e) { /* logging must never break a request */ }
}

const BRAND = `
  <div style="font-family:Georgia,serif;font-size:22px;font-weight:bold;color:#16264a">
    Moment <span style="color:#e4572e">&amp; Mail</span>
  </div>
  <p style="font-family:Arial,sans-serif;font-size:11px;letter-spacing:.14em;color:#5a6a8a;margin:4px 0 18px">
    MAKE IT. SEND IT. KEEP THE MOMENT.
  </p>`;

export function keyDeliveryEmail(base, key) {
  return {
    subject: 'Your Moment & Mail unlock key',
    html: `<div style="max-width:520px;margin:0 auto;padding:24px">
  ${BRAND}
  <p style="font-family:Arial,sans-serif;color:#16264a">Thank you for buying the Clean PNG Pass. Here is your unique unlock key:</p>
  <p style="font-family:Courier New,monospace;font-size:20px;font-weight:bold;letter-spacing:1px;background:#fff8ec;border:1px dashed #c9a227;border-radius:10px;padding:14px;text-align:center">${escapeHtml(key)}</p>
  <ol style="font-family:Arial,sans-serif;color:#16264a;line-height:1.7">
    <li>Open the <a href="${base}/#make" style="color:#c73e1d">card maker</a></li>
    <li>Pick your design and download size</li>
    <li>Paste this key and tap <b>Download Clean PNG</b></li>
  </ol>
  <p style="font-family:Arial,sans-serif;color:#3d4a68;font-size:14px">One unique unlock key works on one device — keep it private. Your order receipt is your proof of payment.</p>
</div>`,
  };
}

export function reminderConfirmEmail(base, name, confirmLink) {
  return {
    subject: 'Confirm your Moment & Mail birthday reminder',
    html: `<div style="max-width:520px;margin:0 auto;padding:24px">
  ${BRAND}
  <p style="font-family:Arial,sans-serif;color:#16264a">Hi ${escapeHtml(name || 'there')} — please confirm that you want a birthday reminder email from Moment &amp; Mail.</p>
  <p style="text-align:center;margin:22px 0"><a href="${confirmLink}" style="font-family:Arial,sans-serif;background:#e4572e;color:#fff;text-decoration:none;font-weight:bold;border-radius:999px;padding:13px 26px">Confirm my reminder</a></p>
  <p style="font-family:Arial,sans-serif;color:#3d4a68;font-size:14px">If you did not ask for this, ignore this email — nothing else will be sent and nothing is activated.</p>
</div>`,
  };
}

export function reminderEmail(base, name, monthName, day, unsubLink) {
  return {
    subject: 'Your Moment & Mail reminder: birthday on ' + monthName + ' ' + day,
    html: `<div style="max-width:520px;margin:0 auto;padding:24px">
  ${BRAND}
  <p style="font-family:Arial,sans-serif;color:#16264a">Hi ${escapeHtml(name || 'there')} — this is the birthday reminder you asked for: <b>${escapeHtml(monthName)} ${escapeHtml(String(day))}</b>.</p>
  <p style="text-align:center;margin:22px 0"><a href="${base}/#make" style="font-family:Arial,sans-serif;background:#e4572e;color:#fff;text-decoration:none;font-weight:bold;border-radius:999px;padding:13px 26px">Make their card</a></p>
  <p style="font-family:Arial,sans-serif;color:#3d4a68;font-size:14px">Free preview, clean download $4.99 once, no subscription.</p>
  <p style="font-family:Arial,sans-serif;color:#5a6a8a;font-size:12px"><a href="${unsubLink}" style="color:#5a6a8a">Unsubscribe from these reminders</a></p>
</div>`,
  };
}

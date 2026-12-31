// Shared HTTP helpers for Moment & Mail Pages Functions.
// Pure ESM + Web-standard APIs only (Request/Response/crypto/fetch),
// so the same code runs on Cloudflare Workers/Pages and in the
// local Node test server (local-preview/server.mjs).

export function json(status, obj) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

export function html(status, body) {
  return new Response(body, {
    status,
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

export function clientIp(request) {
  const ip =
    request.headers.get('cf-connecting-ip') ||
    request.headers.get('x-forwarded-for') ||
    'unknown';
  return ip.split(',')[0].trim().slice(0, 64);
}

// Constant-time string comparison (WebCrypto has no timingSafeEqual).
export function safeEqual(a, b) {
  const enc = new TextEncoder();
  const ea = enc.encode(String(a || ''));
  const eb = enc.encode(String(b || ''));
  if (ea.length === 0 || ea.length !== eb.length) return false;
  let d = 0;
  for (let i = 0; i < ea.length; i++) d |= ea[i] ^ eb[i];
  return d === 0;
}

export async function requireAdmin(request, env) {
  const h = request.headers.get('Authorization') || '';
  const m = h.match(/^Bearer\s+(.+)$/i);
  if (!m || !env.ADMIN_TOKEN) return false;
  return safeEqual(m[1].trim(), env.ADMIN_TOKEN);
}

// Webhook auth: secret token passed in the URL query string
// (Gumroad/Ko-fi config UIs cannot sign payloads or set headers).
export function checkWebhookToken(request, env) {
  const t = new URL(request.url).searchParams.get('token') || '';
  if (!env.WEBHOOK_TOKEN || !t) return false;
  return safeEqual(t, env.WEBHOOK_TOKEN);
}

export async function readJson(request, maxBytes) {
  const max = maxBytes || 10240;
  const len = parseInt(request.headers.get('content-length') || '0', 10);
  if (len > max) return null;
  try { return await request.json(); } catch (e) { return null; }
}

export function baseFrom(request, env) {
  const b = (env && env.PUBLIC_BASE_URL) || new URL(request.url).origin;
  return String(b).replace(/\/+$/, '');
}

export function escapeHtml(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// Strip control characters, trim, cap length — used on every user input.
export function clean(s, maxLen) {
  return String(s == null ? '' : s)
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .trim()
    .slice(0, maxLen);
}

export function randomToken(bytes) {
  const b = new Uint8Array(bytes || 16);
  crypto.getRandomValues(b);
  return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
}

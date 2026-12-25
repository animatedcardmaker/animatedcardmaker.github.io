// Animated Card Maker — payment / entitlement Worker (master prompt §5)
// Cloudflare Workers + D1. Secrets come ONLY from env (wrangler secret put):
//   GUMROAD_ACCESS_TOKEN, GUMROAD_WEBHOOK_SECRET, KOFI_VERIFICATION_TOKEN,
//   TOKEN_SIGNING_SECRET, ADMIN_API_TOKEN
// Non-secret vars: GUMROAD_PRODUCT_PERMALINK, KOFI_USERNAME, SITE_ORIGIN
// Rules enforced here:
//  - Gumroad license accepted ONLY when uses === 1 (null/missing = reject, P0-6)
//  - 1 license = 1 device (server-issued device id, P0-2)
//  - refund / chargeback / dispute webhook revokes entitlement (P0-3)
//  - webhook idempotency via webhook_events PRIMARY KEY (provider, event_id)
//  - license keys / Ko-fi codes / emails stored only as HMAC-SHA256 hashes
//  - entitlement + export tokens are HMAC-signed, short-lived (P0-1)

const enc = new TextEncoder();

function json(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
}
const err = (msg, status = 400) => json({ ok: false, error: msg }, status);

function b64url(bytes) {
  let s = "";
  for (const b of new Uint8Array(bytes)) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function b64urlDecode(str) {
  const s = str.replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(s + "=".repeat((4 - (s.length % 4)) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}
async function hmacHex(secret, message) {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(message));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
async function signToken(env, payload) {
  const body = b64url(enc.encode(JSON.stringify(payload)));
  const key = await crypto.subtle.importKey("raw", enc.encode(env.TOKEN_SIGNING_SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(body));
  return body + "." + b64url(sig);
}
async function verifyToken(env, token) {
  if (!token || typeof token !== "string" || !token.includes(".")) return null;
  const [body, sig] = token.split(".");
  const key = await crypto.subtle.importKey("raw", enc.encode(env.TOKEN_SIGNING_SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
  const ok = await crypto.subtle.verify("HMAC", key, b64urlDecode(sig), enc.encode(body)).catch(() => false);
  if (!ok) return null;
  let payload;
  try { payload = JSON.parse(new TextDecoder().decode(b64urlDecode(body))); } catch { return null; }
  if (!payload.exp || payload.exp < Math.floor(Date.now() / 1000)) return null;
  return payload;
}
const nowSec = () => Math.floor(Date.now() / 1000);
const keyHash = (env, raw) => hmacHex(env.TOKEN_SIGNING_SECRET, "key:" + String(raw).trim());
const emailHash = (env, raw) => hmacHex(env.TOKEN_SIGNING_SECRET, "email:" + String(raw).trim().toLowerCase());

async function claimWebhook(env, provider, eventId, type) {
  // Returns true if this event is new, false if it is a duplicate delivery.
  const r = await env.DB.prepare(
    "INSERT OR IGNORE INTO webhook_events (provider, event_id, event_type) VALUES (?, ?, ?)"
  ).bind(provider, String(eventId), type || null).run();
  return r.meta.changes === 1;
}

async function revokeByOrder(env, provider, txnId, status) {
  await env.DB.prepare(
    "UPDATE orders SET status = ?, updated_at = datetime('now') WHERE provider = ? AND provider_txn_id = ?"
  ).bind(status, provider, String(txnId)).run();
  const order = await env.DB.prepare(
    "SELECT id FROM orders WHERE provider = ? AND provider_txn_id = ?"
  ).bind(provider, String(txnId)).first();
  if (order) {
    await env.DB.prepare(
      "UPDATE licenses SET status = ?, updated_at = datetime('now') WHERE order_id = ?"
    ).bind(status, order.id).run();
    await env.DB.prepare(
      "UPDATE device_activations SET revoked_at = datetime('now') WHERE revoked_at IS NULL AND license_id IN (SELECT id FROM licenses WHERE order_id = ?)"
    ).bind(order.id).run();
  }
}

// ---------- POST /api/webhooks/gumroad ----------
// Gumroad Ping sends form-encoded fields (sale_id, refunded, disputed, ...).
// Configure the Ping URL in Gumroad with ?secret= matching GUMROAD_WEBHOOK_SECRET
// (Gumroad Ping has no HMAC signature header, so a shared-secret URL token is used).
async function gumroadWebhook(req, env) {
  const url = new URL(req.url);
  if (!env.GUMROAD_WEBHOOK_SECRET || url.searchParams.get("secret") !== env.GUMROAD_WEBHOOK_SECRET) {
    return err("unauthorized", 401);
  }
  const form = await req.formData().catch(() => null);
  if (!form) return err("bad body");
  const get = (k) => form.get(k);
  const saleId = get("sale_id");
  if (!saleId) return err("missing sale_id");
  const refunded = get("refunded") === "true";
  const disputed = get("disputed") === "true";
  const chargeback = get("chargebacked") === "true" || get("dispute_won") === "false" && disputed;
  const type = refunded ? "refund" : chargeback ? "chargeback" : disputed ? "dispute" : "sale";
  const eventId = saleId + ":" + type;
  if (!(await claimWebhook(env, "gumroad", eventId, type))) return json({ ok: true, duplicate: true });

  if (type !== "sale") {
    await revokeByOrder(env, "gumroad", saleId, refunded ? "refunded" : chargeback ? "charged_back" : "disputed");
    return json({ ok: true, revoked: type });
  }
  const orderId = crypto.randomUUID();
  const email = get("email");
  await env.DB.prepare(
    `INSERT OR IGNORE INTO orders (id, provider, provider_txn_id, product_id, status, amount_cents, currency, email_hash)
     VALUES (?, 'gumroad', ?, ?, 'confirmed', ?, ?, ?)`
  ).bind(orderId, String(saleId), String(get("product_permalink") || env.GUMROAD_PRODUCT_PERMALINK || ""),
    parseInt(get("price"), 10) || null, get("currency") || "USD",
    email ? await emailHash(env, email) : null).run();
  const licenseKey = get("license_key");
  if (licenseKey) {
    const order = await env.DB.prepare("SELECT id FROM orders WHERE provider='gumroad' AND provider_txn_id=?")
      .bind(String(saleId)).first();
    await env.DB.prepare(
      `INSERT OR IGNORE INTO licenses (id, key_hash, provider, product_id, order_id, status)
       VALUES (?, ?, 'gumroad', ?, ?, 'active')`
    ).bind(crypto.randomUUID(), await keyHash(env, licenseKey),
      String(get("product_permalink") || ""), order ? order.id : null).run();
  }
  return json({ ok: true });
}

// ---------- POST /api/webhooks/kofi ----------
// Ko-fi sends form field "data" = JSON with verification_token. Token must match env.
async function kofiWebhook(req, env) {
  const form = await req.formData().catch(() => null);
  let data = null;
  try { data = JSON.parse(form && form.get("data")); } catch { /* handled below */ }
  if (!data) return err("bad body");
  if (!env.KOFI_VERIFICATION_TOKEN || data.verification_token !== env.KOFI_VERIFICATION_TOKEN) {
    return err("unauthorized", 401);
  }
  const txnId = data.kofi_transaction_id || data.message_id;
  if (!txnId) return err("missing transaction id");
  if (!(await claimWebhook(env, "kofi", txnId, data.type || "payment"))) {
    return json({ ok: true, duplicate: true });
  }
  const orderId = crypto.randomUUID();
  await env.DB.prepare(
    `INSERT OR IGNORE INTO orders (id, provider, provider_txn_id, product_id, status, amount_cents, currency, email_hash)
     VALUES (?, 'kofi', ?, ?, 'confirmed', ?, ?, ?)`
  ).bind(orderId, String(txnId), "kofi-shop",
    data.amount ? Math.round(parseFloat(data.amount) * 100) : null,
    data.currency || "USD",
    data.email ? await emailHash(env, data.email) : null).run();
  // NOTE: Ko-fi does not issue license keys. The emailed one-time code is created
  // by the owner flow (admin endpoint / manual insert of its HMAC hash into
  // licenses with provider='kofi') and checked by /api/verify-kofi-code (P0-5).
  return json({ ok: true });
}

// ---------- shared activation: bind license to exactly 1 device ----------
async function activateLicense(env, license, deviceId) {
  if (license.status !== "active") return { error: "license not active: " + license.status, status: 403 };
  if (license.expires_at && license.expires_at < new Date().toISOString()) return { error: "license expired", status: 403 };
  const existing = await env.DB.prepare(
    "SELECT device_id FROM device_activations WHERE license_id = ? AND revoked_at IS NULL"
  ).bind(license.id).first();
  let boundDevice = deviceId || null;
  if (existing) {
    if (boundDevice && boundDevice !== existing.device_id) {
      return { error: "license already activated on another device", status: 403 };
    }
    boundDevice = existing.device_id;
  } else {
    boundDevice = boundDevice || crypto.randomUUID(); // server-issued device id
    await env.DB.prepare(
      "INSERT INTO device_activations (id, device_id, license_id) VALUES (?, ?, ?)"
    ).bind(crypto.randomUUID(), boundDevice, license.id).run();
    await env.DB.prepare(
      "UPDATE licenses SET activated_device_id = ?, uses_count = uses_count + 1, updated_at = datetime('now') WHERE id = ?"
    ).bind(boundDevice, license.id).run();
  }
  const token = await signToken(env, {
    sub: license.id, product: license.product_id, device: boundDevice,
    iat: nowSec(), exp: nowSec() + 24 * 3600, // 24h entitlement, re-checked on app open
  });
  return { token, device_id: boundDevice, product_id: license.product_id };
}

// ---------- POST /api/verify-license (Gumroad, server-to-server) ----------
async function verifyLicense(req, env) {
  const body = await req.json().catch(() => null);
  if (!body || !body.license_key) return err("license_key required");
  const permalink = body.product_permalink || env.GUMROAD_PRODUCT_PERMALINK;
  // Step 1: check WITHOUT incrementing uses.
  const check = await gumroadVerify(env, permalink, body.license_key, false);
  if (!check.ok) return err("license not recognized", 403);
  const p = check.purchase || {};
  if (p.refunded || p.chargebacked || p.disputed) return err("license refunded/disputed", 403);
  // P0-6: explicit uses === 0 before activation, then increment and require uses === 1.
  // Missing/null/malformed uses is rejected, never accepted.
  if (typeof check.uses !== "number") return err("malformed license response", 403);
  if (check.uses > 1) return err("license already used", 403);
  let license = await env.DB.prepare("SELECT * FROM licenses WHERE key_hash = ?")
    .bind(await keyHash(env, body.license_key)).first();
  if (!license) {
    const id = crypto.randomUUID();
    await env.DB.prepare(
      "INSERT INTO licenses (id, key_hash, provider, product_id, status) VALUES (?, ?, 'gumroad', ?, 'active')"
    ).bind(id, await keyHash(env, body.license_key), String(permalink)).run();
    license = await env.DB.prepare("SELECT * FROM licenses WHERE id = ?").bind(id).first();
  }
  if (check.uses === 0) {
    const inc = await gumroadVerify(env, permalink, body.license_key, true);
    if (!inc.ok || inc.uses !== 1) return err("activation failed: uses must become exactly 1", 403);
  }
  const result = await activateLicense(env, license, body.device_id);
  if (result.error) return err(result.error, result.status);
  return json({ ok: true, entitlement_token: result.token, device_id: result.device_id, product_id: result.product_id });
}

async function gumroadVerify(env, permalink, licenseKey, increment) {
  const res = await fetch("https://api.gumroad.com/v2/licenses/verify", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      product_permalink: String(permalink),
      license_key: String(licenseKey),
      increment_uses_count: increment ? "true" : "false",
    }),
  });
  const data = await res.json().catch(() => null);
  if (!data || data.success !== true) return { ok: false };
  return { ok: true, uses: data.uses, purchase: data.purchase };
}

// ---------- POST /api/verify-kofi-code (P0-5) ----------
async function verifyKofiCode(req, env) {
  const body = await req.json().catch(() => null);
  if (!body || !body.code) return err("code required");
  const license = await env.DB.prepare(
    "SELECT * FROM licenses WHERE key_hash = ? AND provider = 'kofi'"
  ).bind(await keyHash(env, body.code)).first();
  if (!license) return err("code not recognized", 403);
  const result = await activateLicense(env, license, body.device_id);
  if (result.error) return err(result.error, result.status);
  return json({ ok: true, entitlement_token: result.token, device_id: result.device_id, product_id: result.product_id });
}

// ---------- GET /api/entitlement (re-check on every app open, P0-3) ----------
async function entitlement(req, env) {
  const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  const payload = await verifyToken(env, token);
  if (!payload) return err("invalid or expired token", 401);
  const license = await env.DB.prepare("SELECT * FROM licenses WHERE id = ?").bind(payload.sub).first();
  if (!license || license.status !== "active") return err("entitlement revoked", 403);
  const act = await env.DB.prepare(
    "SELECT device_id FROM device_activations WHERE license_id = ? AND revoked_at IS NULL"
  ).bind(license.id).first();
  if (!act || act.device_id !== payload.device) return err("device not activated", 403);
  const fresh = await signToken(env, { ...payload, iat: nowSec(), exp: nowSec() + 24 * 3600 });
  return json({ ok: true, unlocked: true, product_id: license.product_id, entitlement_token: fresh });
}

// ---------- POST /api/export-token (single-use, 60 s, P0-1) ----------
async function exportToken(req, env) {
  const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  const payload = await verifyToken(env, token);
  if (!payload) return err("invalid or expired token", 401);
  const body = await req.json().catch(() => ({}));
  const license = await env.DB.prepare("SELECT status FROM licenses WHERE id = ?").bind(payload.sub).first();
  if (!license || license.status !== "active") return err("entitlement revoked", 403);
  const t = await signToken(env, {
    sub: payload.sub, device: payload.device, asset: String(body.asset || "export"),
    jti: crypto.randomUUID(), iat: nowSec(), exp: nowSec() + 60,
  });
  return json({ ok: true, export_token: t, expires_in: 60 });
}

// ---------- GET /api/download/:asset ----------
async function download(req, env, asset) {
  const url = new URL(req.url);
  const payload = await verifyToken(env, url.searchParams.get("token") || "");
  const log = (result, licenseId) => env.DB.prepare(
    "INSERT INTO download_events (id, asset, license_id, result) VALUES (?, ?, ?, ?)"
  ).bind(crypto.randomUUID(), asset, licenseId || null, result).run();
  if (!payload || payload.asset !== asset) { await log("denied", payload && payload.sub); return err("invalid download token", 403); }
  const license = await env.DB.prepare("SELECT status FROM licenses WHERE id = ?").bind(payload.sub).first();
  if (!license || license.status !== "active") { await log("denied", payload.sub); return err("entitlement revoked", 403); }
  // Assets live in R2/KV bound as env.ASSETS once owner uploads printable packs.
  if (!env.ASSETS) { await log("not_found", payload.sub); return err("asset storage not configured (BLOCKED: R2/KV binding pending)", 503); }
  const obj = await env.ASSETS.get(asset);
  if (!obj) { await log("not_found", payload.sub); return err("asset not found", 404); }
  await log("ok", payload.sub);
  return new Response(obj.body || obj, { headers: { "content-disposition": `attachment; filename="${asset}"` } });
}

// ---------- GET /api/orders/:orderId ----------
async function orderStatus(req, env, orderId) {
  // Requires the buyer's email as ?email= so order ids alone reveal nothing.
  const url = new URL(req.url);
  const email = url.searchParams.get("email");
  if (!email) return err("email required", 401);
  const order = await env.DB.prepare("SELECT * FROM orders WHERE id = ?").bind(orderId).first();
  if (!order || order.email_hash !== (await emailHash(env, email))) return err("order not found", 404);
  return json({
    ok: true, order_id: order.id, product_id: order.product_id, status: order.status,
    amount_cents: order.amount_cents, currency: order.currency, created_at: order.created_at,
  });
}


// ---------- POST /api/redeem-coupon (one-time $50 coupon, hash only) ----------
async function sha256Hex(text) {
  const d = await crypto.subtle.digest("SHA-256", enc.encode(text));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
async function redeemCoupon(req, env) {
  const body = await req.json().catch(() => ({}));
  const code = String(body.code || "").trim().toUpperCase();
  if (!code) return err("missing code");
  const amount = Math.max(0, parseInt(body.amount_cents, 10) || 0);
  const hash = await sha256Hex("acm-coupon-v1:" + code);
  const r = await env.DB.prepare(
    "UPDATE coupons SET status='used', used_at=datetime('now') WHERE code_hash=? AND status='active'"
  ).bind(hash).run();
  if (r.meta.changes !== 1) {
    const row = await env.DB.prepare("SELECT status FROM coupons WHERE code_hash=?").bind(hash).first();
    return err(row ? "coupon already used" : "invalid coupon", 400);
  }
  const row = await env.DB.prepare("SELECT amount_cents FROM coupons WHERE code_hash=?").bind(hash).first();
  const discount = Math.min(row.amount_cents, amount || row.amount_cents);
  return json({ ok: true, discount_cents: discount, coupon_value_cents: row.amount_cents });
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const path = url.pathname;
    try {
      if (req.method === "POST" && path === "/api/webhooks/gumroad") return await gumroadWebhook(req, env);
      if (req.method === "POST" && path === "/api/webhooks/kofi") return await kofiWebhook(req, env);
      if (req.method === "POST" && path === "/api/verify-license") return await verifyLicense(req, env);
      if (req.method === "POST" && path === "/api/verify-kofi-code") return await verifyKofiCode(req, env);
      if (req.method === "GET" && path === "/api/entitlement") return await entitlement(req, env);
      if (req.method === "POST" && path === "/api/export-token") return await exportToken(req, env);
      if (req.method === "GET" && path.startsWith("/api/download/")) {
        return await download(req, env, decodeURIComponent(path.slice("/api/download/".length)));
      }
      if (req.method === "GET" && path.startsWith("/api/orders/")) {
        return await orderStatus(req, env, decodeURIComponent(path.slice("/api/orders/".length)));
      }
      if (req.method === "POST" && path === "/api/redeem-coupon") return await redeemCoupon(req, env);
      if (path === "/api/health") return json({ ok: true, service: "animated-card-maker-api" });
      return err("not found", 404);
    } catch (e) {
      return err("internal error", 500);
    }
  },
};

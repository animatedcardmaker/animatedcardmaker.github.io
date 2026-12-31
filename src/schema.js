// AUTO-GENERATED from schema.sql — do not edit by hand; edit schema.sql and re-run the generator.
export const SCHEMA_SQL = `-- ============================================================
-- Moment & Mail — Cloudflare D1 schema (SQLite)
-- Apply with:
--   wrangler d1 execute momentandmail-db --remote --file=schema.sql
--   (add --local for local development)
-- All statements are idempotent (IF NOT EXISTS) so they can be
-- re-run safely. The app also self-heals the schema on first
-- request (src/schema.js mirrors this file exactly).
-- ============================================================

-- Orders received from Gumroad / Ko-fi webhooks.
-- order_ref is the provider's sale/transaction id; for Ko-fi it is
-- stored with a "kofi:" prefix so the two namespaces never collide.
CREATE TABLE IF NOT EXISTS orders (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  provider      TEXT NOT NULL,                    -- 'gumroad' | 'kofi' | 'admin'
  order_ref     TEXT NOT NULL UNIQUE,             -- provider sale id / 'kofi:<txid>' / 'manual:<id>'
  product       TEXT NOT NULL,                    -- 'clean-png-pass' | 'custom-card' | 'unknown:<slug>' | 'kofi-other'
  amount_cents  INTEGER,
  currency      TEXT,
  buyer_email   TEXT,
  status        TEXT NOT NULL DEFAULT 'paid',     -- 'paid' | 'refunded' | 'recorded'
  raw_payload   TEXT,                             -- webhook JSON kept for audit (truncated to 8 KB)
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Unlock keys for the Clean PNG Pass ($4.99 once).
-- One key works on one device: device_id is NULL until first use,
-- then locked to that device. status: 'active' | 'revoked'.
CREATE TABLE IF NOT EXISTS unlock_keys (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  key             TEXT NOT NULL UNIQUE,           -- format MM-XXXX-XXXX-XXXX-XXXX
  order_ref       TEXT,                           -- links to orders.order_ref (nullable for admin-issued keys)
  buyer_email     TEXT,
  product         TEXT NOT NULL DEFAULT 'clean-png-pass',
  status          TEXT NOT NULL DEFAULT 'active',
  device_id       TEXT,                           -- bound on first verify
  device_bound_at TEXT,
  note            TEXT,
  created_at      TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_keys_order ON unlock_keys(order_ref);

-- Saved cards synced from the card maker (optional feature,
-- disabled unless ENABLE_SAVED_CARDS_SYNC=true).
CREATE TABLE IF NOT EXISTS saved_cards (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  client_id  TEXT NOT NULL,                       -- anonymous per-device id generated in the browser
  occasion   TEXT,
  to_name    TEXT,
  from_name  TEXT,
  message    TEXT,
  size       TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_cards_client ON saved_cards(client_id);

-- Birthday reminder signups (double opt-in: pending -> confirmed,
-- or 'unsubscribed'). Emails are sent when month/day matches today.
CREATE TABLE IF NOT EXISTS reminders (
  id                 INTEGER PRIMARY KEY AUTOINCREMENT,
  email              TEXT NOT NULL,
  display_name       TEXT,
  month              INTEGER NOT NULL,            -- 1..12
  day                INTEGER NOT NULL,            -- 1..31
  status             TEXT NOT NULL DEFAULT 'pending',   -- pending | confirmed | unsubscribed
  confirm_token      TEXT NOT NULL UNIQUE,        -- 32-byte hex
  unsubscribe_token  TEXT NOT NULL UNIQUE,        -- 32-byte hex
  last_sent_year     INTEGER,                     -- UTC year of the last successful send (one email per year)
  last_sent_at       TEXT,
  created_at         TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_reminders_due ON reminders(month, day, status);

-- Fixed-window rate limiting counters (per bucket + IP).
CREATE TABLE IF NOT EXISTS rate_limits (
  bucket       TEXT NOT NULL,
  ip           TEXT NOT NULL,
  window_start INTEGER NOT NULL,                  -- unix seconds, window start
  count        INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (bucket, ip, window_start)
);

-- Audit log of every email the backend attempts to send.
CREATE TABLE IF NOT EXISTS email_log (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  to_email   TEXT,
  template   TEXT,
  status     TEXT,                                -- 'sent' | 'failed' | 'skipped'
  detail     TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
`;

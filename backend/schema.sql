-- Animated Card Maker — D1 schema (master prompt §5)
-- Apply: wrangler d1 execute acm-db --file=schema.sql   (local first: --local)
-- No secrets in this file. License keys / codes / emails are stored ONLY as
-- HMAC-SHA256 hashes (key_hash / email_hash), never in plain text.

CREATE TABLE IF NOT EXISTS orders (
  id              TEXT PRIMARY KEY,               -- internal order id (uuid)
  provider        TEXT NOT NULL CHECK (provider IN ('gumroad','kofi')),
  provider_txn_id TEXT NOT NULL,
  product_id      TEXT NOT NULL,
  status          TEXT NOT NULL DEFAULT 'pending'
                  CHECK (status IN ('pending','confirmed','refunded','charged_back','disputed','cancelled')),
  amount_cents    INTEGER,
  currency        TEXT,
  email_hash      TEXT,                           -- HMAC-SHA256 of lowercased email
  created_at      TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at      TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (provider, provider_txn_id)
);

CREATE TABLE IF NOT EXISTS licenses (
  id                  TEXT PRIMARY KEY,           -- internal license id (uuid)
  key_hash            TEXT NOT NULL UNIQUE,       -- HMAC-SHA256 of license key / Ko-fi code
  provider            TEXT NOT NULL CHECK (provider IN ('gumroad','kofi')),
  product_id          TEXT NOT NULL,
  order_id            TEXT REFERENCES orders(id),
  status              TEXT NOT NULL DEFAULT 'active'
                      CHECK (status IN ('active','refunded','charged_back','disputed','revoked','expired')),
  activated_device_id TEXT,                       -- server-issued device id (1 device only)
  uses_count          INTEGER NOT NULL DEFAULT 0,
  expires_at          TEXT,
  created_at          TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at          TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS device_activations (
  id           TEXT PRIMARY KEY,
  device_id    TEXT NOT NULL,                     -- server-issued, random
  license_id   TEXT NOT NULL REFERENCES licenses(id),
  created_at   TEXT NOT NULL DEFAULT (datetime('now')),
  revoked_at   TEXT,
  UNIQUE (license_id, device_id)
);
-- One active device per license is enforced in code + this partial index:
CREATE UNIQUE INDEX IF NOT EXISTS idx_one_active_device
  ON device_activations (license_id) WHERE revoked_at IS NULL;

CREATE TABLE IF NOT EXISTS download_events (
  id         TEXT PRIMARY KEY,
  asset      TEXT NOT NULL,
  license_id TEXT REFERENCES licenses(id),
  result     TEXT NOT NULL CHECK (result IN ('ok','denied','not_found')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS webhook_events (
  provider    TEXT NOT NULL,
  event_id    TEXT NOT NULL,
  event_type  TEXT,
  received_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (provider, event_id)                -- idempotency: duplicate delivery = no-op
);

CREATE INDEX IF NOT EXISTS idx_orders_email_hash ON orders (email_hash);
CREATE INDEX IF NOT EXISTS idx_licenses_status   ON licenses (status);

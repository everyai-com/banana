-- WhatsApp channel, waitlist, alert engine and broker connections.

-- People who asked for access (web or WhatsApp) before they have an account.
CREATE TABLE waitlist (
  id          TEXT PRIMARY KEY,
  phone       TEXT UNIQUE,               -- E.164
  email       TEXT UNIQUE,
  name        TEXT,
  source      TEXT NOT NULL DEFAULT 'web', -- web | whatsapp
  note        TEXT,
  status      TEXT NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting','invited','joined')),
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Inbound WhatsApp message ids we already handled (Meta retries webhooks).
CREATE TABLE whatsapp_inbound (
  wa_message_id TEXT PRIMARY KEY,
  phone         TEXT NOT NULL,
  user_id       TEXT,
  received_at   TEXT NOT NULL DEFAULT (datetime('now'))
);

-- One row per alert send attempt; also used to avoid sending the same nudge twice a day.
CREATE TABLE alert_deliveries (
  id          TEXT PRIMARY KEY,
  alert_id    TEXT NOT NULL REFERENCES alerts(id) ON DELETE CASCADE,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  channel     TEXT NOT NULL,
  dedupe_key  TEXT NOT NULL,             -- e.g. alert id + IST date
  status      TEXT NOT NULL CHECK (status IN ('sent','skipped_no_consent','skipped_no_phone','failed')),
  message     TEXT,
  error       TEXT,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE UNIQUE INDEX idx_alert_deliveries_dedupe ON alert_deliveries(alert_id, dedupe_key);

-- Reference prices the alert engine compares against (index levels, NAVs). Filled by price jobs.
CREATE TABLE market_quotes (
  symbol      TEXT PRIMARY KEY,           -- e.g. NIFTY50, or AMFI scheme code
  price_paise INTEGER NOT NULL,
  prev_close_paise INTEGER,
  updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Broker links. No credentials ever: only the provider and a display label.
CREATE TABLE broker_connections (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider    TEXT NOT NULL,              -- mock_csv | mock_cas | (future: zerodha, groww ...)
  label       TEXT,
  status      TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','revoked')),
  last_sync_at TEXT,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_broker_user ON broker_connections(user_id);

-- Orders proposed by an agent; only executed after explicit user confirmation and with the flag on.
CREATE TABLE order_intents (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  connection_id TEXT NOT NULL REFERENCES broker_connections(id) ON DELETE CASCADE,
  side        TEXT NOT NULL CHECK (side IN ('buy','sell')),
  symbol      TEXT NOT NULL,
  quantity    REAL NOT NULL,
  status      TEXT NOT NULL DEFAULT 'pending_confirmation' CHECK (status IN ('pending_confirmation','confirmed','executed','rejected','cancelled')),
  broker_ref  TEXT,
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  confirmed_at TEXT
);

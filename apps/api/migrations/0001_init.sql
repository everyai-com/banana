-- Banana foundation schema. Money is stored in paise (INTEGER) to avoid float errors.
-- Never store Aadhaar, PAN, bank or demat credentials (enforced in src/lib/guard.ts).

CREATE TABLE users (
  id            TEXT PRIMARY KEY,
  email         TEXT UNIQUE,
  phone         TEXT UNIQUE,              -- E.164, e.g. +919876543210 (for voice/WhatsApp)
  name          TEXT NOT NULL,
  password_hash TEXT,                     -- PBKDF2-SHA256, NULL for OTP-only users
  locale        TEXT NOT NULL DEFAULT 'en-IN',
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE sessions (
  id          TEXT PRIMARY KEY,           -- SHA-256 of the bearer token, never the token itself
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  channel     TEXT NOT NULL DEFAULT 'web',-- web | voice | whatsapp | service
  expires_at  TEXT NOT NULL,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_sessions_user ON sessions(user_id);

-- AES-256-GCM encrypted items. Key comes from the VAULT_KEY secret; key_version allows rotation.
CREATE TABLE vault_items (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind        TEXT NOT NULL,              -- e.g. note, nominee, insurance_policy, broker_name
  label       TEXT NOT NULL,
  ciphertext  TEXT NOT NULL,              -- base64
  iv          TEXT NOT NULL,              -- base64, 12 bytes
  key_version INTEGER NOT NULL DEFAULT 1,
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_vault_user ON vault_items(user_id);

-- One structured profile per user.
CREATE TABLE financial_profiles (
  user_id               TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  age                   INTEGER,
  city                  TEXT,
  occupation            TEXT,
  monthly_income_paise  INTEGER,
  monthly_expense_paise INTEGER,
  dependents            INTEGER,
  risk_profile          TEXT CHECK (risk_profile IN ('conservative','moderate','aggressive')),
  investment_horizon    TEXT,             -- short | medium | long
  tax_regime            TEXT CHECK (tax_regime IN ('old','new')),
  experience            TEXT,             -- beginner | intermediate | advanced
  updated_at            TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Free-form memory facts the voice/chat agent learns ("prefers Hindi", "saving for daughter's college").
CREATE TABLE memory_facts (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  category    TEXT NOT NULL DEFAULT 'general', -- general | preference | goal | life_event | risk
  fact        TEXT NOT NULL,
  source      TEXT NOT NULL DEFAULT 'user',    -- user | voice | chat | whatsapp | system
  source_ref  TEXT,                            -- e.g. conversation id
  confidence  REAL NOT NULL DEFAULT 1.0,
  active      INTEGER NOT NULL DEFAULT 1,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_memory_user ON memory_facts(user_id, active);

CREATE TABLE holdings (
  id               TEXT PRIMARY KEY,
  user_id          TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  asset_type       TEXT NOT NULL CHECK (asset_type IN ('equity','mutual_fund','etf','bond','fd','gold','ppf','epf','nps','crypto','cash','other')),
  symbol           TEXT,                  -- NSE/BSE symbol or AMFI scheme code
  name             TEXT NOT NULL,
  exchange         TEXT,                  -- NSE | BSE | null
  quantity         REAL NOT NULL DEFAULT 0,
  avg_cost_paise   INTEGER NOT NULL DEFAULT 0, -- per unit
  last_price_paise INTEGER,                    -- per unit, filled by price jobs
  price_updated_at TEXT,
  created_at       TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at       TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_holdings_user ON holdings(user_id);

CREATE TABLE goals (
  id                   TEXT PRIMARY KEY,
  user_id              TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name                 TEXT NOT NULL,
  category             TEXT NOT NULL DEFAULT 'other', -- retirement | education | house | emergency | travel | wedding | other
  target_paise         INTEGER NOT NULL,
  current_paise        INTEGER NOT NULL DEFAULT 0,
  monthly_sip_paise    INTEGER NOT NULL DEFAULT 0,
  target_date          TEXT,
  priority             INTEGER NOT NULL DEFAULT 2,     -- 1 high .. 3 low
  status               TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','achieved','paused','abandoned')),
  created_at           TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at           TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_goals_user ON goals(user_id);

-- A call or chat session on any channel.
CREATE TABLE conversations (
  id           TEXT PRIMARY KEY,
  user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  channel      TEXT NOT NULL CHECK (channel IN ('voice','chat','whatsapp')),
  external_id  TEXT,                     -- e.g. Ultravox call id, WhatsApp thread id
  summary      TEXT,
  status       TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','ended','failed')),
  started_at   TEXT NOT NULL DEFAULT (datetime('now')),
  ended_at     TEXT,
  duration_sec INTEGER,
  metadata     TEXT                      -- JSON
);
CREATE INDEX idx_conversations_user ON conversations(user_id, started_at);
CREATE UNIQUE INDEX idx_conversations_ext ON conversations(channel, external_id) WHERE external_id IS NOT NULL;

CREATE TABLE messages (
  id              TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  role            TEXT NOT NULL CHECK (role IN ('user','assistant','tool','system')),
  content         TEXT NOT NULL,
  tool_name       TEXT,
  metadata        TEXT,                  -- JSON
  created_at      TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_messages_conv ON messages(conversation_id, created_at);

CREATE TABLE alerts (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind        TEXT NOT NULL,             -- price | goal | sip_reminder | news | custom
  title       TEXT NOT NULL,
  body        TEXT,
  rule        TEXT,                      -- JSON trigger rule, interpreted by the alerts worker
  channel     TEXT NOT NULL DEFAULT 'web', -- web | whatsapp | voice
  status      TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','triggered','dismissed')),
  triggered_at TEXT,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_alerts_user ON alerts(user_id, status);

-- Consent ledger: append-only; latest row per (user, purpose) wins.
CREATE TABLE consents (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  purpose     TEXT NOT NULL,             -- terms | privacy | call_recording | whatsapp_messages | memory | marketing
  granted     INTEGER NOT NULL,
  version     TEXT NOT NULL DEFAULT 'v1',
  channel     TEXT NOT NULL DEFAULT 'web',
  ip          TEXT,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_consents_user ON consents(user_id, purpose, created_at);

-- Append-only audit log. Never contains decrypted vault contents.
CREATE TABLE audit_log (
  id          TEXT PRIMARY KEY,
  user_id     TEXT,
  actor       TEXT NOT NULL,             -- user | agent:voice | agent:chat | system | service
  action      TEXT NOT NULL,             -- e.g. vault.read, holding.create, auth.login
  target_type TEXT,
  target_id   TEXT,
  ip          TEXT,
  detail      TEXT,                      -- JSON, redacted
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_audit_user ON audit_log(user_id, created_at);

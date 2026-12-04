-- Investment thesis engine: cached research (shared across users), each user's theses, and why they hold what they hold.

-- Fetched source data and generated instrument theses, keyed like 'screener:RELIANCE' or 'thesis:v1:stock:RELIANCE'.
CREATE TABLE research_cache (
  key        TEXT PRIMARY KEY,
  value      TEXT NOT NULL,                -- JSON
  fetched_at TEXT NOT NULL DEFAULT (datetime('now')),
  expires_at TEXT NOT NULL
);
CREATE INDEX idx_research_cache_expiry ON research_cache(expires_at);

-- Theses a user asked for (the Thesis screen's history). payload is the instrument thesis plus this user's portfolio fit.
CREATE TABLE theses (
  id             TEXT PRIMARY KEY,
  user_id        TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind           TEXT NOT NULL CHECK (kind IN ('stock','fund','ipo')),
  instrument_key TEXT NOT NULL,            -- 'stock:RELIANCE', 'fund:122639', 'ipo:<slug>'
  title          TEXT NOT NULL,
  payload        TEXT NOT NULL,            -- JSON
  created_at     TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at     TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (user_id, instrument_key)
);
CREATE INDEX idx_theses_user ON theses(user_id, updated_at);

-- The user's own reason for holding something, with what the numbers looked like then (for thesis drift).
CREATE TABLE holding_theses (
  holding_id        TEXT PRIMARY KEY REFERENCES holdings(id) ON DELETE CASCADE,
  user_id           TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reason            TEXT NOT NULL,
  review_every_days INTEGER NOT NULL DEFAULT 90,
  snapshot          TEXT NOT NULL DEFAULT '{}', -- JSON: price, weight, and valuation at the time
  written_at        TEXT NOT NULL DEFAULT (datetime('now')),
  reviewed_at       TEXT,
  next_review_at    TEXT NOT NULL              -- YYYY-MM-DD
);
CREATE INDEX idx_holding_theses_user ON holding_theses(user_id);

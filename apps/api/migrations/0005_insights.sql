-- Portfolio intelligence: live prices with previous close (daily briefing), fund metadata (X-ray),
-- purchase dates and transactions (tax view).
ALTER TABLE holdings ADD COLUMN prev_price_paise INTEGER;     -- previous close / previous NAV, per unit
ALTER TABLE holdings ADD COLUMN price_date TEXT;              -- trading date of last_price_paise (YYYY-MM-DD)
ALTER TABLE holdings ADD COLUMN isin TEXT;                    -- fund/stock ISIN (from CAS or mfapi.in)
ALTER TABLE holdings ADD COLUMN fund_category TEXT;           -- AMFI category, e.g. "Equity Scheme - Large Cap Fund"
ALTER TABLE holdings ADD COLUMN fund_house TEXT;              -- AMC name
ALTER TABLE holdings ADD COLUMN expense_ratio_pct REAL;       -- reported TER, % a year; NULL = estimate from category
ALTER TABLE holdings ADD COLUMN acquired_at TEXT;             -- first purchase date when known (YYYY-MM-DD)

-- Buys and sells, for FIFO capital gains. Keyed by (asset_type, symbol) like holdings, so re-imports can replace them.
CREATE TABLE investment_transactions (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  asset_type  TEXT NOT NULL,
  symbol      TEXT NOT NULL,
  txn_date    TEXT NOT NULL,              -- YYYY-MM-DD
  kind        TEXT NOT NULL CHECK (kind IN ('buy','sell')),
  units       REAL NOT NULL CHECK (units > 0),
  price_paise INTEGER NOT NULL,           -- per unit (NAV or trade price)
  source      TEXT NOT NULL DEFAULT 'user', -- user | cas | broker
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_txn_user ON investment_transactions(user_id, asset_type, symbol, txn_date);

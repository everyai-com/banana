-- Proactive nudges: Banana talks first. At most one nudge per user per IST day (unique index below).
CREATE TABLE nudges (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  ist_date    TEXT NOT NULL,              -- YYYY-MM-DD in IST; one nudge a day
  kind        TEXT NOT NULL,              -- market_fall | holding_move | goal_off_track | sip_day | salary_day | tax_harvest | ipo_open
  ref         TEXT,                       -- what it is about (goal id, symbol, FY), for cooldowns
  title       TEXT NOT NULL,
  body        TEXT NOT NULL,
  opener      TEXT NOT NULL,              -- Banana's first line on the "Talk about it" call
  facts       TEXT NOT NULL,              -- JSON: the figures the text was written from (and checked against)
  writer      TEXT NOT NULL DEFAULT 'template', -- model | template
  review      TEXT,                       -- JSON: what the check caught in a model draft, if anything
  status      TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new','seen','dismissed','acted')),
  push_status TEXT,                       -- sent | skipped_* | failed (NULL = not tried)
  whatsapp_status TEXT,
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  seen_at     TEXT,
  acted_at    TEXT
);
CREATE UNIQUE INDEX idx_nudges_daily ON nudges(user_id, ist_date);
CREATE INDEX idx_nudges_user_kind ON nudges(user_id, kind, ref);

-- Native app push tokens (APNs now, FCM later). A token is a device address, not a credential.
CREATE TABLE push_devices (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token       TEXT NOT NULL UNIQUE,
  platform    TEXT NOT NULL CHECK (platform IN ('ios','android')),
  provider    TEXT NOT NULL CHECK (provider IN ('apns','fcm')),
  sandbox     INTEGER NOT NULL DEFAULT 0,  -- APNs development (Xcode debug) token
  app_version TEXT,
  status      TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','invalid')),
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  last_seen_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_push_devices_user ON push_devices(user_id, status);

-- News behind a move (Exa search), cached per symbol per IST day so a busy market costs one lookup per stock.
CREATE TABLE news_cache (
  key         TEXT PRIMARY KEY,            -- SYMBOL:YYYY-MM-DD
  json        TEXT,                        -- {headline, why, source, url, published} or NULL when nothing was found
  fetched_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

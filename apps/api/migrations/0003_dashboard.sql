-- Dashboard support: user roles (admin console), connected apps. (waitlist comes from 0002.)
ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user','admin'));

-- Apps a user has linked (WhatsApp, Google Calendar, broker statement import...). Never credentials.
CREATE TABLE connected_apps (
  id           TEXT PRIMARY KEY,
  user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider     TEXT NOT NULL,            -- whatsapp | google_calendar | cams | kfintech | zerodha_console | email
  status       TEXT NOT NULL DEFAULT 'connected' CHECK (status IN ('connected','disconnected','error')),
  detail       TEXT,                     -- non-sensitive label, e.g. masked number
  connected_at TEXT NOT NULL DEFAULT (datetime('now')),
  last_sync_at TEXT,
  UNIQUE (user_id, provider)
);

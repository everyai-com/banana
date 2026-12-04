-- Days a user opened Banana (IST calendar days), for the Home streak. One row per user per day.
CREATE TABLE checkins (
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day        TEXT NOT NULL,                          -- YYYY-MM-DD in IST
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, day)
);

-- One row per agent turn (text chat, WhatsApp) or voice call: latency, tokens, cost, and what the output review did.
CREATE TABLE turn_metrics (
  id                 TEXT PRIMARY KEY,
  user_id            TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  conversation_id    TEXT REFERENCES conversations(id) ON DELETE CASCADE,
  channel            TEXT NOT NULL,           -- chat | whatsapp | voice
  model              TEXT NOT NULL,
  first_token_ms     INTEGER,                 -- request -> model's first word
  first_shown_ms     INTEGER,                 -- request -> first reviewed word the user saw
  total_ms           INTEGER NOT NULL,        -- whole turn (for voice: call length)
  model_ms           INTEGER NOT NULL DEFAULT 0,
  tool_ms            INTEGER NOT NULL DEFAULT 0,
  model_calls        INTEGER NOT NULL DEFAULT 0,
  tool_calls         INTEGER NOT NULL DEFAULT 0,
  input_tokens       INTEGER NOT NULL DEFAULT 0,
  output_tokens      INTEGER NOT NULL DEFAULT 0,
  cache_read_tokens  INTEGER NOT NULL DEFAULT 0,
  cache_write_tokens INTEGER NOT NULL DEFAULT 0,
  cost_usd           REAL NOT NULL DEFAULT 0,
  violations         TEXT,                    -- comma-separated review violations that replaced the reply
  repaired           INTEGER NOT NULL DEFAULT 0,
  created_at         TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_turn_metrics_time ON turn_metrics(created_at);
CREATE INDEX idx_turn_metrics_user ON turn_metrics(user_id, created_at);

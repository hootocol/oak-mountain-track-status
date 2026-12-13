-- Alerts (D28): browsers that asked for them, what about, and alerts on their
-- way. A browser is known only by its push address and keys, which only it
-- and its push service have.
CREATE TABLE push_subscription (
  endpoint TEXT PRIMARY KEY,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE push_topic (
  topic TEXT NOT NULL,
  endpoint TEXT NOT NULL REFERENCES push_subscription (endpoint) ON DELETE CASCADE,
  PRIMARY KEY (topic, endpoint)
);

-- An alert waits a short while before it goes, so a change undone in time
-- sends nothing; was is what it changed from. Sent in parts: sent_to is the
-- last address it went to (addresses go in order), null until it starts.
CREATE TABLE push_alert (
  id INTEGER PRIMARY KEY,
  tag TEXT NOT NULL,
  topic TEXT NOT NULL,
  was TEXT NOT NULL,
  message TEXT NOT NULL,
  send_after TEXT NOT NULL,
  sent_to TEXT,
  is_done INTEGER NOT NULL DEFAULT 0 CHECK (is_done IN (0, 1))
);

-- A browser's own topics, looked up by its address.
CREATE INDEX push_topic_endpoint ON push_topic (endpoint);

CREATE INDEX push_alert_waiting ON push_alert (is_done, send_after);
CREATE INDEX push_alert_tag ON push_alert (tag);

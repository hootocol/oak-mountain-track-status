-- Releases riders have been alerted about (D34), so each release alerts
-- once, however long ago its alert went and whatever is deployed after.
CREATE TABLE release_alert (
  version TEXT PRIMARY KEY,
  queued_at TEXT NOT NULL
);

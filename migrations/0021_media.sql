-- The photo library (D39): photos and short clips the operator adds for the
-- track's posts. The files are in R2 (the MEDIA bucket) under media_key; this
-- is what's known of each. Admin only.
CREATE TABLE media (
  -- Never reused: a browser may still hold a deleted file under its address.
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  media_key TEXT NOT NULL UNIQUE,
  kind TEXT NOT NULL CHECK (kind IN ('photo', 'video')),
  content_type TEXT NOT NULL,
  bytes INTEGER NOT NULL,
  file_name TEXT,
  description TEXT NOT NULL DEFAULT '',
  added_at TEXT NOT NULL,
  added_by TEXT NOT NULL
);

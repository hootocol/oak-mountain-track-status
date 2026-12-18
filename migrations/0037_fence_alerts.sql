-- Fence alerts (D47): a motion clip from a camera the admin picked, recorded
-- while the alerts are on, alerts riders who ticked it, with the clip.

-- Each camera's own choice, kept until the admin changes it: separate from
-- where its photos show. Off until picked.
ALTER TABLE camera ADD COLUMN is_fence_alert INTEGER NOT NULL DEFAULT 0;
-- When it was picked: its clips from before never alert.
ALTER TABLE camera ADD COLUMN fence_since TEXT;

-- When they're on: one row. Times are the track's HH:MM.
CREATE TABLE fence_setting (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  -- The box when closing the track: on with the closure. Ticked by default.
  is_on_when_closed INTEGER NOT NULL DEFAULT 1,
  -- Every night in the span, whatever the status: off until switched on.
  is_nightly INTEGER NOT NULL DEFAULT 0,
  nightly_start TEXT NOT NULL DEFAULT '22:00',
  nightly_end TEXT NOT NULL DEFAULT '04:00',
  paused_until TEXT,
  -- Off until turned on, over everything.
  is_turned_off INTEGER NOT NULL DEFAULT 0,
  -- When they last came on (null while off): only clips recorded since count.
  on_since TEXT,
  -- When Blink's clips were last read.
  checked_at TEXT,
  -- When the last fence alert went: at most one in 12 hours (user,
  -- 2026-12-18); clips in between are kept and shown, without one.
  alerted_at TEXT
);
INSERT INTO fence_setting (id) VALUES (1);

-- The clips that alerted, kept 7 days: only Blink's address is kept, and the
-- video is read from Blink when a rider plays it.
CREATE TABLE fence_clip (
  -- Blink's number for the clip.
  id INTEGER PRIMARY KEY,
  camera_id INTEGER NOT NULL,
  camera_name TEXT NOT NULL,
  address TEXT NOT NULL,
  recorded_at TEXT NOT NULL,
  found_at TEXT NOT NULL
);
CREATE INDEX fence_clip_recorded_at ON fence_clip (recorded_at);

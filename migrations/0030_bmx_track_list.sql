-- USA BMX's list of US tracks, where each one is, read again each week so
-- tracks that open, close or move are known without anyone remembering to
-- ask (user, 2026-12-16). One row: tracks is JSON, [state, city, name,
-- latitude, longitude] each. tried_on is the last day a read was tried, so
-- a failed read waits a day.
CREATE TABLE bmx_track_list (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  read_on TEXT,
  tried_on TEXT NOT NULL,
  tracks TEXT NOT NULL DEFAULT '[]'
);

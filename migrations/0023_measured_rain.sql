-- Rain measured at the Weather Service stations nearest the track (user,
-- 2026-12-14), each hour, stamped in UTC for the hour ending then
-- (2026-12-14T13:00Z). Kept 8 days; the every-minute job adds to it every
-- 15 minutes.
CREATE TABLE measured_rain (
  station TEXT NOT NULL,
  hour TEXT NOT NULL,
  inches REAL NOT NULL,
  fetched_at TEXT NOT NULL,
  PRIMARY KEY (station, hour)
);

-- When each station was last tried and last read: a station is tried every
-- 15 minutes, read or not, and read from a little before its last read, so
-- one that's down catches up its own hours.
CREATE TABLE rain_station (
  station TEXT PRIMARY KEY,
  tried_at TEXT NOT NULL,
  read_at TEXT
);

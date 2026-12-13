-- Other tracks' races, from USA BMX's event list (user, 2026-12-13), read
-- once a day for the nearby states, so Moto can answer "where can I race a
-- multi-point this weekend?". seen_on is the day a read last saw the race; a
-- race the next full read doesn't see is gone from the list, so it's dropped.
CREATE TABLE bmx_event (
  id INTEGER PRIMARY KEY,
  kind TEXT NOT NULL,
  name TEXT NOT NULL,
  from_date TEXT NOT NULL,
  to_date TEXT NOT NULL,
  track TEXT NOT NULL,
  city TEXT,
  state TEXT NOT NULL,
  latitude REAL,
  longitude REAL,
  signup TEXT,
  racing TEXT,
  fee TEXT,
  seen_on TEXT NOT NULL
);

-- Where the day's read is (it takes a few runs), and the last day it was read
-- through: one row.
CREATE TABLE bmx_event_read (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  read_on TEXT NOT NULL,
  state_index INTEGER NOT NULL,
  page INTEGER NOT NULL,
  done_on TEXT
);

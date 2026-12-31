-- Volunteers and the races they help at (PLAN item 19). Each volunteer is
-- a phone: its browser keeps a secret, and only the secret's hash is kept
-- here. Adults only (18 or older, a parent signs up a teenager): the full
-- name and mobile number are seen only by track staff, never by families
-- (user, 2026-12-30). A new volunteer counts at once; staff approve or deny
-- after the fact. A denied one is kept, with no races, so neither that
-- phone nor that number can sign up again.
CREATE TABLE volunteer (
  id INTEGER PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  first_name TEXT NOT NULL,
  last_name TEXT NOT NULL,
  phone TEXT NOT NULL,
  show_name INTEGER NOT NULL,
  likes TEXT NOT NULL DEFAULT '[]',
  state TEXT NOT NULL DEFAULT 'new' CHECK (state IN ('new', 'approved', 'denied')),
  -- A one-way code for the internet connection a new volunteer signed up
  -- from, made with that day's key, so it means nothing after the day:
  -- a few new volunteers a day from one place, and staff see which came
  -- from the same place.
  came_from TEXT,
  created_at TEXT NOT NULL,
  reviewed_at TEXT,
  reviewed_by TEXT
);

CREATE INDEX volunteer_phone ON volunteer (phone);
CREATE INDEX volunteer_state ON volunteer (state, created_at);
CREATE INDEX volunteer_came_from ON volunteer (came_from);

-- Who's helping at each race, the job their race lead gave them (none yet:
-- wherever needed) and their answer to "Still coming?". A race postponed or
-- cancelled keeps its crew (its makeup starts empty); a race removed takes
-- them with it.
CREATE TABLE crew (
  race_date TEXT NOT NULL REFERENCES race (race_date) ON DELETE CASCADE,
  volunteer_id INTEGER NOT NULL REFERENCES volunteer (id) ON DELETE CASCADE,
  job TEXT,
  answer TEXT CHECK (answer IN ('yes', 'no')),
  created_at TEXT NOT NULL,
  PRIMARY KEY (race_date, volunteer_id)
);

CREATE INDEX crew_volunteer ON crew (volunteer_id, race_date);

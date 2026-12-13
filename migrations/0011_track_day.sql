-- Each day's weather and the estimate made that morning (D32), so it can be
-- checked against what the operator marked (status_change). A day the
-- operator didn't mark is unknown, never taken as open. answer is what the
-- operator said when the admin page asked; the *_at columns note when the
-- morning check and the noon look at tomorrow ran, so each runs once a day.
CREATE TABLE track_day (
  day_date TEXT PRIMARY KEY,
  rain_in REAL,
  night_rain_in REAL,
  high_f REAL,
  chance TEXT CHECK (chance IN ('likely_open', 'unsure', 'likely_closed')),
  why TEXT,
  answer TEXT CHECK (answer IN ('fine', 'closed', 'opened')),
  morning_at TEXT,
  ahead_at TEXT
);

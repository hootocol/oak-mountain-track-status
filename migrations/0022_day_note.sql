-- The operator's note on a day (user, 2026-12-14): what the track was really
-- like, for the forecast review to learn from. One a day; emptied, it's gone.
CREATE TABLE day_note (
  day_date TEXT PRIMARY KEY,
  note TEXT NOT NULL,
  noted_at TEXT NOT NULL
);

-- Every status the operator sets (D3, D5). The latest row is the current status.
CREATE TABLE status_change (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  status TEXT NOT NULL CHECK (status IN ('open', 'closed_wet', 'closed_track_work')),
  changed_at TEXT NOT NULL,
  changed_by TEXT NOT NULL
);

-- Race days (D6): racing starts right after practice & registration ends.
CREATE TABLE race (
  race_date TEXT PRIMARY KEY,
  practice_start TEXT NOT NULL,
  practice_end TEXT NOT NULL,
  CHECK (practice_start < practice_end)
);

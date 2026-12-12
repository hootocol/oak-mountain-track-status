-- A free clinic before a race's practice & registration (D19); both empty for
-- none. The API checks the times.
ALTER TABLE race ADD COLUMN clinic_start TEXT;
ALTER TABLE race ADD COLUMN clinic_end TEXT;

-- Practice on a day (D18), announced or cancelled by the operator on the day.
CREATE TABLE practice (
  practice_date TEXT PRIMARY KEY,
  practice_start TEXT NOT NULL,
  practice_end TEXT NOT NULL,
  is_on INTEGER NOT NULL CHECK (is_on IN (0, 1)),
  announced_at TEXT NOT NULL,
  announced_by TEXT NOT NULL,
  CHECK (practice_start < practice_end)
);

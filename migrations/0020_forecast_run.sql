-- Recent forecast runs (user, 2026-12-13): each run's hourly rain and chance
-- of rain, yesterday through 2 days ahead, as JSON (shared/rainMemory.ts), so
-- a newer run can't make the site forget rain an earlier one saw. Kept 12
-- hours, then deleted.
CREATE TABLE forecast_run (
  id INTEGER PRIMARY KEY,
  fetched_at TEXT NOT NULL,
  run TEXT NOT NULL
);

CREATE INDEX forecast_run_fetched_at ON forecast_run (fetched_at);

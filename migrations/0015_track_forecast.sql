-- The 7-day track forecast (user, 2026-12-13): days the operator set, such
-- as a planned work day. A day not here follows the weather's rain rules.
-- Only a forecast: it never changes the track's status.
CREATE TABLE track_forecast (
  forecast_date TEXT PRIMARY KEY,
  forecast TEXT NOT NULL CHECK (forecast IN ('open', 'wet', 'work')),
  set_at TEXT NOT NULL,
  set_by TEXT NOT NULL
);

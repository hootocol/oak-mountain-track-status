-- The Weather Service's newest forecast for the track (user, 2027-01-01:
-- "Weather Service first"): its rain and chance of rain each hour, as JSON
-- stamped in UTC, kept every 30 minutes. Only the newest is kept.
CREATE TABLE weather_service_run (
  fetched_at TEXT NOT NULL,
  run TEXT NOT NULL
);

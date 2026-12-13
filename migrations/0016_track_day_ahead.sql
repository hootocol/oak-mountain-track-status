-- The 7-day track forecast riders saw for a day, kept the day before at the
-- noon look at tomorrow (D36): the operator's if set, else the weather's. It
-- is checked against what happened on the admin's Forecast tab, next to the
-- 6 AM estimate (chance). Null when there was none.
ALTER TABLE track_day ADD COLUMN ahead_forecast TEXT
  CHECK (ahead_forecast IN ('open', 'unsure', 'wet', 'work'));

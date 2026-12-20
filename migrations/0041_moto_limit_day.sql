-- Moto's daily limits raised for one day (user, 2026-12-20): a row for the
-- day the operator raised them; any other day has the usual limits.
CREATE TABLE moto_limit_day (
  limit_date TEXT PRIMARY KEY,
  visitor_limit INTEGER NOT NULL,
  site_limit INTEGER NOT NULL
);

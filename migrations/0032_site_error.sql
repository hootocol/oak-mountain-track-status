-- The site's errors, for the admin page (user, 2026-12-16): one row for
-- each kind of failure, counted, with its latest reason, so one that
-- repeats every minute, or with a new request id each time, stays one row.
-- Times are UTC to the minute. Reasons have phone numbers and emails taken
-- out; nothing a rider sent is kept. No index: the table holds a few dozen
-- rows, and an index would double the writes.
CREATE TABLE site_error (
  what TEXT PRIMARY KEY,
  reason TEXT NOT NULL,
  first_at TEXT NOT NULL,
  last_at TEXT NOT NULL,
  times INTEGER NOT NULL
);

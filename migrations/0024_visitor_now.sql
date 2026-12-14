-- Who's on the site, and on the admin pages, right now (D26; user,
-- 2026-12-14). A visitor is the same one-way code as in visitor_day, never an
-- address or browser, and a row goes once it's older than a few minutes.
CREATE TABLE visitor_now (
  site TEXT NOT NULL,
  visitor TEXT NOT NULL,
  seen_at INTEGER NOT NULL,
  PRIMARY KEY (site, visitor)
) WITHOUT ROWID; -- one write a row, not two (no separate key index)

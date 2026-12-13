-- Rider questions, answered by Claude (D31).

-- The USA BMX rulebook's text, for rules questions. It's USA BMX's, so it never
-- goes in the repo: scripts/load-rulebook.mjs loads it, in parts, because D1
-- takes statements of up to 100 KB. Questions use the newest edition.
CREATE TABLE rulebook_part (
  edition TEXT NOT NULL,
  part INTEGER NOT NULL,
  body TEXT NOT NULL,
  PRIMARY KEY (edition, part)
);

-- Questions each visitor asked each day, for the daily limits. A visitor is the
-- day's one-way code, as in visitor_day; earlier days are deleted.
CREATE TABLE ask_count (
  ask_date TEXT NOT NULL,
  visitor TEXT NOT NULL,
  asks INTEGER NOT NULL,
  PRIMARY KEY (ask_date, visitor)
);

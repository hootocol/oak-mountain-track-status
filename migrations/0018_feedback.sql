-- Feedback about the site from riders and families (user, 2026-12-13): kept a
-- year with phone numbers and emails taken out, and nothing about who sent it.
-- sent_at is to the minute only, and page only one of the site's own.
CREATE TABLE feedback (
  id INTEGER PRIMARY KEY,
  sent_at TEXT NOT NULL,
  sent_date TEXT NOT NULL,
  kind TEXT CHECK (kind IN ('idea', 'problem', 'like')),
  message TEXT NOT NULL,
  page TEXT
);

-- Feedback sent a day, each visitor's (a one-way code), for the daily limits;
-- counted like ask_count, and earlier days deleted.
CREATE TABLE feedback_count (
  feedback_date TEXT NOT NULL,
  visitor TEXT NOT NULL,
  sends INTEGER NOT NULL,
  PRIMARY KEY (feedback_date, visitor)
);

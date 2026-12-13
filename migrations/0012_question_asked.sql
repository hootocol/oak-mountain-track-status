-- Moto's questions, for the admin page (user, 2026-12-13): each question and
-- Moto's answer (null when it couldn't answer), with phone numbers and emails
-- taken out, and nothing about who asked. Riders are mostly kids (COPPA), so
-- rows older than 30 days are deleted.
CREATE TABLE question_asked (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  asked_at TEXT NOT NULL,
  asked_date TEXT NOT NULL,
  question TEXT NOT NULL,
  answer TEXT
);

CREATE INDEX question_asked_by_date ON question_asked (asked_date);

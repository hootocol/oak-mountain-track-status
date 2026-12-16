-- Lessons the operator teaches Moto on the admin page, read before every
-- answer (user, 2026-12-16). Plain words from the operator only; riders'
-- questions never become lessons.
CREATE TABLE moto_lesson (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  lesson TEXT NOT NULL,
  added_on TEXT NOT NULL
);

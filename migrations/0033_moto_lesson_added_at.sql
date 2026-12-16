-- When a lesson was taught, to the minute (UTC), for the admin page's list
-- (user, 2026-12-16). Null for the lessons taught before this.
ALTER TABLE moto_lesson ADD COLUMN added_at TEXT;

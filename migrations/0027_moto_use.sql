-- Who asked Moto what today, for telling misuse from heavy real use on the
-- admin page (user, 2026-12-15). asker is the day's one-way visitor code, as
-- in ask_count; it is set back to null once the day is over, so questions
-- are tied to a person for that day only (COPPA). from_site is 1 when the
-- request carried the site's Origin header, as every browser on the site
-- sends, 0 when not, null before this.
ALTER TABLE question_asked ADD COLUMN asker TEXT;
ALTER TABLE question_asked ADD COLUMN from_site INTEGER;
-- Only today's questions have an asker, so forgetting them every minute
-- reads just those rows, not the whole month.
CREATE INDEX question_asked_by_asker ON question_asked (asked_date)
  WHERE asker IS NOT NULL;

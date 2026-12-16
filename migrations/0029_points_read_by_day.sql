-- A read of a past season begun through the day, while past seasons are
-- still to come (user, 2026-12-16; D44): through, it leaves done_on, the day
-- this season was last read through, so that night still reads this season.
ALTER TABLE points_read ADD COLUMN by_day INTEGER NOT NULL DEFAULT 0;

-- A read through is now marked by page 0, no page being next (pages count
-- from 1); one finished before that is marked so too.
UPDATE points_read SET page = 0 WHERE done_on = read_on;

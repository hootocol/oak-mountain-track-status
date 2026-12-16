-- Read every past season of USA BMX's standings again (user, 2026-12-16),
-- one at a time through the day, newest first, so their pages keep each
-- rider's membership number: two riders with one name (John Mooney in AL01
-- and in CA06) were shown as one. Only the "final" marks go; every page
-- stays until its season is read again, and older code reads the same.
DELETE FROM points_season;

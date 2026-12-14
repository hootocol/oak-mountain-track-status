-- Each day's hours of sunshine and top wind in mph, kept with its rain and
-- high (user, 2026-12-14: "It needs to read sunshine and wind"), so the
-- forecast review can weigh them. Null for days before they were read.
ALTER TABLE track_day ADD COLUMN sun_hours REAL;
ALTER TABLE track_day ADD COLUMN wind_mph REAL;

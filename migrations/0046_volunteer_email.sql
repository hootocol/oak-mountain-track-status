-- A volunteer's email address (user, 2026-12-31: "if we're going to email
-- people, they need to give us their email address as well when they sign
-- up"), for workday invites and help-needed emails. Required from now on;
-- a volunteer who signed up before has none until they next save.
ALTER TABLE volunteer ADD COLUMN email TEXT;

-- Where a volunteer's family rides and lives (user, 2027-01-02: "I need to
-- be able to discern who is real"), asked of new sign-ups: one of the home
-- tracks offered (shared/homeTrack.ts) and a 5-digit zip, which staff see
-- as miles from the track. Null for those who signed up before, until they
-- next save their details; cleared when a volunteer is denied.
ALTER TABLE volunteer ADD COLUMN home_track TEXT;
ALTER TABLE volunteer ADD COLUMN zip TEXT;

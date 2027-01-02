-- Telling riders the track may be wet (user, 2027-01-02): rain measured
-- after the operator last said how the track is.
-- wet_at: when the operator was told riders are told; again only after
-- they next say. wet_looked_at: when the rain kept was last looked at, so
-- it's looked at once each time more is kept. fine_at: when the operator
-- last answered "Leave it as it is today" on the weather card, which says
-- the track is fine as a status does. Null until then.
ALTER TABLE track_day ADD COLUMN wet_at TEXT;
ALTER TABLE track_day ADD COLUMN wet_looked_at TEXT;
ALTER TABLE track_day ADD COLUMN fine_at TEXT;

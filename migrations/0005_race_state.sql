-- Whether a race is still on, and where a postponed race moved to once that's
-- known (D27). Moving a race adds a make-up race on the new date, linked back
-- to the race it replaces by makeup_for, so only that race is ever taken away
-- with it.
ALTER TABLE race ADD COLUMN state TEXT NOT NULL DEFAULT 'on'
  CHECK (state IN ('on', 'postponed', 'cancelled'));
ALTER TABLE race ADD COLUMN postponed_to TEXT;
ALTER TABLE race ADD COLUMN makeup_for TEXT;

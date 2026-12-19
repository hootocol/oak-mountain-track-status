-- A test fence alert (D49): the admin's own phone gets one with a clip
-- already in Blink, so the alert and its clip can be seen without anyone at
-- the track. Only the last test's clip is kept, to play from the alert; it
-- is never listed for riders and never starts the 12-hour hold.
ALTER TABLE fence_setting ADD COLUMN test_clip_id INTEGER;
ALTER TABLE fence_setting ADD COLUMN test_clip_address TEXT;
-- When the test went: its clip plays for FENCE_CLIP_DAYS after.
ALTER TABLE fence_setting ADD COLUMN test_sent_at TEXT;

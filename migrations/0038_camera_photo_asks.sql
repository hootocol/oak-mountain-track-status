-- Asking cameras for a new photo (user, 2026-12-18): a camera whose newest
-- photo is 3 hours old is asked for another, at most every 3 hours.

-- The kind of camera, as Blink lists it (camera, mini or doorbell): each
-- kind is asked at its own address. Filled at each read.
ALTER TABLE camera ADD COLUMN kind TEXT;

-- When it was last asked for a new photo; null before it ever was.
ALTER TABLE camera ADD COLUMN photo_asked_at TEXT;

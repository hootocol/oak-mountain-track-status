-- A clip Blink was still uploading (user, 2026-12-19): fence alerts wait
-- for the whole clip, but alert anyway after a few minutes. A clip kept
-- before Blink had it whole may be cut short, so its video is never kept
-- at the edge; it's read from Blink each time.
ALTER TABLE fence_clip ADD COLUMN is_partial INTEGER NOT NULL DEFAULT 0 CHECK (is_partial IN (0, 1));
-- The last test alert's clip (D49) is listed for riders too, marked as a
-- test, so it can be watched again once closed (user, 2026-12-19): its
-- camera and when it was recorded, as a kept clip has them.
ALTER TABLE fence_setting ADD COLUMN test_clip_camera TEXT;
ALTER TABLE fence_setting ADD COLUMN test_clip_recorded_at TEXT;

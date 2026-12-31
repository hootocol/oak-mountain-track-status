-- The admin alert for a race in the next 4 days with no race lead (user,
-- 2026-12-31): phones that get the weather check's admin alerts get it too.
INSERT OR IGNORE INTO push_topic (topic, endpoint)
SELECT 'admin-race-leads', endpoint FROM push_topic WHERE topic = 'admin';

-- Admin alerts split into kinds, each ticked on its own under the admin
-- page's bell (user, 2026-12-15). The weather check keeps the old name;
-- phones that had admin alerts keep getting feedback alerts too.
INSERT OR IGNORE INTO push_topic (topic, endpoint)
SELECT 'admin-feedback', endpoint FROM push_topic WHERE topic = 'admin';

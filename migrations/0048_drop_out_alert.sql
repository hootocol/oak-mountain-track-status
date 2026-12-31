-- Each person's own races' drop-outs (user, 2026-12-31), kept as their own
-- topic: phones that get the weather check's admin alerts, turned on by
-- someone with a name on People, get them too.
INSERT OR IGNORE INTO push_topic (topic, endpoint)
SELECT 'lead-' || p.id, s.endpoint
FROM admin_subscriber s
JOIN person p ON p.email = s.email
JOIN push_topic t ON t.endpoint = s.endpoint AND t.topic = 'admin';

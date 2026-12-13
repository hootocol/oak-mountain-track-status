-- Phones that turned alerts on before "Something new on the site" was
-- offered get it ticked too (user, 2026-12-13; D34). Each can untick it
-- under the bell; phones that already had it keep it once.
INSERT OR IGNORE INTO push_topic (topic, endpoint)
SELECT 'whats-new', endpoint FROM push_subscription;

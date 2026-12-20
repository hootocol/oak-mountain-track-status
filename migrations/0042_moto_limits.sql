-- Moto's usual daily limits, set by the operator from now on (user,
-- 2026-12-15): one row while set; without it, the site's own.
CREATE TABLE moto_limit_setting (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  visitor_limit INTEGER NOT NULL,
  site_limit INTEGER NOT NULL
);

-- The admin alerts near the limits sent today, one of each kind a day:
-- 'site' or 'person'.
CREATE TABLE moto_limit_alert (
  alert_date TEXT NOT NULL,
  kind TEXT NOT NULL,
  PRIMARY KEY (alert_date, kind)
);

-- An admin alert of its own; phones that get the weather check's admin
-- alerts get these too.
INSERT OR IGNORE INTO push_topic (topic, endpoint)
SELECT 'admin-moto-limits', endpoint FROM push_topic WHERE topic = 'admin';

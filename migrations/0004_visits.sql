-- Counting visits without storing who visited (D26). Each visitor is a
-- one-way code made from their address, their browser and that day's random
-- key. No address or browser is stored; the first visit of a later day deletes
-- the key, after which (and Cloudflare's restore window) the codes can't be
-- traced back.
CREATE TABLE visit_salt (
  visit_date TEXT PRIMARY KEY,
  salt TEXT NOT NULL
);

CREATE TABLE visitor_day (
  visit_date TEXT NOT NULL,
  visitor TEXT NOT NULL,
  visits INTEGER NOT NULL CHECK (visits > 0),
  PRIMARY KEY (visit_date, visitor)
);

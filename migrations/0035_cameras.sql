-- Track photos from the track's Blink cameras (D45). The Blink sign-in: one
-- row. No password is ever kept: only the tokens Blink hands back, which
-- this site alone reads (never sent to a page). Admin only.
CREATE TABLE blink_account (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  -- This site, as one device to Blink: kept from one sign-in to the next.
  hardware_id TEXT NOT NULL,
  access_token TEXT,
  refresh_token TEXT,
  expires_at TEXT,
  account_id INTEGER,
  region TEXT,
  signed_in_at TEXT,
  -- A sign-in waiting for the code Blink sent (JSON: cookies, its page's
  -- token, the PKCE secret), and when it started; it times out.
  pending TEXT,
  pending_at TEXT,
  -- Blink stopped taking the sign-in; the operator is alerted once.
  is_refused INTEGER NOT NULL DEFAULT 0,
  read_at TEXT
);

-- Each camera, as Blink lists it, and its newest photo: only the latest is
-- kept (in the row: a photo is a few hundred KB, under D1's 2 MB).
CREATE TABLE camera (
  -- Blink's number for it.
  id INTEGER PRIMARY KEY,
  network_id INTEGER NOT NULL,
  name TEXT NOT NULL,
  -- Off, the admin page only, or the site too: off until the operator picks.
  shown TEXT NOT NULL DEFAULT 'off' CHECK (shown IN ('off', 'admin', 'site')),
  -- Blink's address for its newest photo, to tell when there's a newer one.
  photo_address TEXT,
  photo BLOB,
  photo_type TEXT,
  taken_at TEXT,
  seen_at TEXT NOT NULL
);

-- An admin alert of its own: Blink needs signing in again. Phones that get
-- the weather check's admin alerts get these too.
INSERT OR IGNORE INTO push_topic (topic, endpoint)
SELECT 'admin-cameras', endpoint FROM push_topic WHERE topic = 'admin';

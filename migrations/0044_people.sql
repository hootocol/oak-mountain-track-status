-- Who may sign in to the admin besides the operator (PLAN item 20), and as
-- what: an admin (everything but this list) or a race lead (their races'
-- crews). Emails are kept in lower case. The operator's own row, if there
-- is one, has no role: it holds only the name volunteers see when the
-- operator leads a race, and lets no one in, so an email taken off
-- ADMIN_EMAILS signs in only as what the People list gives it, if anything.
-- The operator is whoever ADMIN_EMAILS names.
CREATE TABLE person (
  id INTEGER PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  role TEXT CHECK (role IN ('admin', 'lead')),
  created_at TEXT NOT NULL
);

-- Who leads each race (PLAN item 19): one lead a race, picked by any lead.
-- A race or a person gone takes their part here with them.
CREATE TABLE race_lead (
  race_date TEXT PRIMARY KEY REFERENCES race (race_date) ON DELETE CASCADE,
  person_id INTEGER NOT NULL REFERENCES person (id) ON DELETE CASCADE,
  set_at TEXT NOT NULL
);

CREATE INDEX race_lead_person ON race_lead (person_id, race_date);

-- Whose phone gets admin alerts (D32), by the email that turned them on, so
-- someone taken off the People list, or made a race lead, stops getting
-- them at once. A phone forgotten takes its row with it.
CREATE TABLE admin_subscriber (
  endpoint TEXT PRIMARY KEY REFERENCES push_subscription (endpoint) ON DELETE CASCADE,
  email TEXT NOT NULL
);

CREATE INDEX admin_subscriber_email ON admin_subscriber (email);

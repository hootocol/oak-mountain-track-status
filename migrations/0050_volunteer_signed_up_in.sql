-- Where a sign-up was made, 'app' (the Home Screen app) or 'browser',
-- recorded once when it's made (user, 2027-01-01): on an iPhone, Safari and
-- the app keep separate memories, so a volunteer who signed up in Safari
-- signs up again in the app, and approving the app one moves the other's
-- races onto it. Null for one made before this was asked.
ALTER TABLE volunteer ADD COLUMN signed_up_in TEXT;

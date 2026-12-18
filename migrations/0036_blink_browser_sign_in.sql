-- The Blink sign-in started in the operator's own browser (user, 2026-12-18;
-- PLAN D45): Blink's bot protection turns the site's own sign-in away, so the
-- operator signs in in a browser and pastes back the address it ends at. The
-- PKCE verifier for that sign-in waits here until then.
ALTER TABLE blink_account ADD COLUMN browser_verifier TEXT;
ALTER TABLE blink_account ADD COLUMN browser_at TEXT;

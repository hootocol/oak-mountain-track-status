# Oak Mountain Track Status

Personal project for Oak Mountain BMX: **not a Clinekt project**. No Jira, no `CD-`
ticket keys, no Clinekt conventions (casing rules, release notes, Fix Versions do not
apply).

**Read `docs/PLAN.md` first.** It is the source of truth for requirements, decisions,
architecture and the checklist. Update it in the same commit as any decision change,
and tick checklist items as they land.

## Hard rules

- **Never commit a secret.** This repo is public. Nothing in it is secret today: the
  Access team domain and AUD tag in `wrangler.jsonc` aren't secrets. `.dev.vars` is
  ignored and stays that way.
- **The admin API fails closed.** Every `/admin/api/*` call checks the Cloudflare
  Access token (`worker/auth.ts`). Don't add an admin route outside `/admin/api/`, and
  don't loosen the localhost-only dev sign-in.
- Track time is America/Chicago (`shared/trackTime.ts`); dates and times are stored as
  the track's local `YYYY-MM-DD` and `HH:MM`.
- TDD for `shared/`, the Worker and the weather reading.
- **Leave things better than you found them** (user, 2026-12-20): a flaky or broken test, or
  a problem met along the way, gets fixed whether or not your change caused it. "Known
  flaky" or "failed before my change" is a diagnosis, not a reason to move on.

## Releases

**Ask the user before every release** (user, 2026-12-17): when work is ready,
ask whether to release it now or wait for more work to combine into one
release. Commit and push as usual, but don't add the release entry, bump the
version or run `npm run deploy` until the user says to release. This applies to
every session working in this repo.

Every deploy is a release with notes riders read (user, 2026-12-13; PLAN D34):

- Add it at the top of `RELEASES` in `shared/releases.ts` and set the same version in
  `package.json` (and the two root entries of `package-lock.json`), in the commit you
  deploy.
- Claude picks the version: the last number for fixes and small changes, the middle
  for something new riders can use, the first only for a rebuild. Admin-only changes
  are releases too, noted in a line for the track staff.
- Notes list **everything** the release brought riders, not a sample (user,
  2026-12-13), and every new thing has a `how`: how to use or try it, with the
  exact button and page names, shown as "Try it:".
- Notes say the **value**: what each change means for riders and families, not what
  was built (user, 2026-12-13). A short title, then New / Improved / Fixed, one plain
  line each. Admin features go in when riders feel them (a heads-up to the operator
  means a status that's right sooner); staff-only polish riders never feel can stay
  out, but every release says something. No technical words, no USA BMX trial
  membership (D19). Each release has its date.
- Deploying a release with a New list alerts riders who ticked "Something new on
  the site": the every-minute job sends its first New line (so that line must make sense on
  its own, with no title beside it: user, 2026-12-14), once ever per version, at most
  one a day between 9 am and 8 pm (user, 2026-12-13); a second release that day
  waits for the next morning, and only the newest then alerts.
  Fix-only and improvement-only releases don't alert (user, 2026-12-13), so put a
  change under New only when it's really something new riders can use.
- `npm run deploy` refuses a version already released from another commit, or
  uncommitted changes, then tags the commit `vX.Y.Z` and pushes the tag **before**
  building and deploying, so every live release can be rolled back to.
- Rolling back: `npx wrangler rollback` puts the Worker back to the version before,
  at once. To go back to a release by its tag: `git checkout vX.Y.Z`, then
  `CI=1 npm run deploy` (a tagged commit may be deployed again), then
  `git checkout main`. Neither undoes a database migration, so migrations only add
  (never drop or rename) and older code still runs on the newer database. The
  exception is the user's call: when a schema is replaced and only this code read
  it, the user may have the old one removed in the same release (user, 2026-12-31,
  for clinic types, PLAN D54), accepting that a rollback past it breaks until
  deployed forward again. Say so in that release's notes for the staff.

## Repo

- `github.com/hootocol/oak-mountain-track-status` (public), branch `main` only.
- Commit as the GitHub no-reply address (set in this repo's local git config).
- `@cloudflare/vite-plugin` is pinned to v1: v2 (Dec 2026) moved the config out of
  `wrangler.jsonc` into `cloudflare.config.ts`, ahead of Cloudflare's guides (PLAN D15).

## Commands

```bash
npm install
cp .dev.vars.example .dev.vars   # first time: local admin sign-in
npm run db:migrate:local         # first time, and after adding a migration
npm run dev                      # site and API on localhost
npm run build                    # typecheck + production build
npm run lint
npm test                         # Vitest watch mode; `npm run test:run` for one run
npm run format                   # Prettier (no semicolons, single quotes)
```

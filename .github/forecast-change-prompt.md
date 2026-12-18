The track's operator decided changes to the Track forecast's rules on the
site's admin page (Improve the forecast). The GitHub issue below holds the
list they deployed, under "The operator's changes", then the conversation
with Claude behind it.

**The operator's changes decide.** Make each one as listed, and nothing else,
even where Claude advised against it or the log has few days to go on: they
run the track and it's their call. Use the conversation only to fill in
details the list leaves open (which numbers, which days), and where it still
leaves something open, pick the plainest reading and say what you picked. Never refuse because the data is thin, the change seems unwise, or
Claude disagreed: say so under "Things to check" instead, for the operator to
weigh before approving.

Work the way this repo does (read CLAUDE.md and docs/PLAN.md first):

- The rules live in `shared/trackDrying.ts`, their one home. Write a failing
  test first, then the change.
- **Keep every rule the list doesn't change.** Add tests; edit or remove an
  existing test only where a change on the list makes it wrong, and name each
  one under "Things to check". The workflow shows the operator every test you
  edited or removed, and every weather case whose answer moved, before they
  approve.
- Each day's hours of sunshine and top wind are read already
  (`sunHours` and `windMph` on `RainDay` in `shared/weather.ts`), and may be
  null. If the change needs something the site doesn't read yet (humidity),
  add it to the weather reading in `shared/weather.ts` (and the
  Open-Meteo request in `weatherUrl`) with tests.
- Keep `RULES_IN_WORDS` in `shared/trackDrying.ts` true to the new rules: Moto explains the track forecast to riders from it, and the forecast review reads it, so it must say every rule `openChances` runs, with its numbers, in the order it runs them.
- Record the decision in `docs/PLAN.md` (D32), and add a ticked item to the
  section 5 checklist, before the line starting `- [ ] Refresh Moto`.
- Add a release at the top of `RELEASES` in `shared/releases.ts`: today's
  date, a short title and one Improved line saying what riders gain, in plain
  words with no technical terms. Bump the last number of the version, and set
  the same version in `package.json` and the two root entries of
  `package-lock.json`.
- Run `npx prettier --write` on the files you changed, then `npx vitest run`,
  `npm run lint` and `npm run build`. All must pass.
- Don't commit, push or open a pull request: the workflow does that once the
  checks pass, and the operator approves it there.
- Change nothing only if a change on the list can't be built at all: it
  contradicts itself, or it needs something no weather source gives. Then
  say exactly what's missing and how they could word it so it can be made.

End with "**What changed:**", the change as made in plain words (each rule
before and after, with the numbers), "**Things to check:**" for anything you
picked or any concern, and two or three plain sentences for the operator on
what riders will notice.

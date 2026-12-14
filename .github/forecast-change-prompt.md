The track's operator agreed a change to the Track forecast's rules with Claude
on the site's admin page (Improve the forecast). The GitHub issue below holds
the conversation. Make the change Claude's last answer describes, as the
operator agreed it, and nothing else.

Work the way this repo does (read CLAUDE.md and docs/PLAN.md first):

- The rules live in `shared/trackDrying.ts`, their one home. Write a failing
  test first, then the change.
- If the change needs something the site doesn't read yet (sunshine, wind,
  humidity), add it to the weather reading in `shared/weather.ts` (and the
  Open-Meteo request in `weatherUrl`) with tests.
- Keep `RULES_IN_WORDS` in `shared/trackDrying.ts` true to the new rules.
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
- If the change can't be made safely, or the conversation doesn't agree on
  one, change nothing and say why.

End with two or three plain sentences for the operator: what changed and
what riders will notice.

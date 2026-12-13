# Oak Mountain Track Status: plan

The source of truth for what the site does and why. Change it in the same commit as
any decision, and tick the checklist as items land.

## 1. Purpose

Riders and families check one page to see whether they can ride the Oak Mountain BMX
track today, and what races are coming up. The track operator (Marshall Mooney) updates
it from his phone.

The track is open whenever Oak Mountain State Park is open, unless we close it. The park
sets the hours, not us, so the site shows no opening hours.

## 2. Decisions

| #   | Decision                                                                       | Why / details                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| --- | ------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D1  | **Hosting: Cloudflare's free tier, no AWS** (user, 2026-12-12)                 | One Cloudflare Worker serves the React site (static assets) and a small API; the data lives in Cloudflare D1 (SQLite). Deployed from this repo. Free at this size; a custom domain is the only cost.                                                                                                                                                                                                                                                                                                                                                                                    |
| D2  | **Admin sign-in: Cloudflare Access, email one-time code**                      | No passwords to build or lose. Access guards `/admin` and `/admin/*` (pages and the admin API). The Worker also checks the Access token (`Cf-Access-Jwt-Assertion`, verified with `jose` against the team's certs, issuer and AUD tag) on every admin call, and refuses everyone while `ACCESS_TEAM_DOMAIN` or `ACCESS_AUD` is unset. Only emails on the `ADMIN_EMAILS` secret count, even with a valid token, in case the Access policy is ever too loose. One admin for now: the operator (user).                                                                                     |
| D3  | **Statuses: Open, Closed – wet track, Closed – track work** (user)             | Closed says "Check back later": no expected reopening time, because it usually isn't known. No "practice only". The status is the last one the operator set.                                                                                                                                                                                                                                                                                                                                                                                                                            |
| D4  | **Race day is shown from the schedule, not set by hand** (user)                | On a race date, an open track shows **Race day!**, made to feel exciting, with the practice & registration times; racing starts right after. A closure set by the operator still wins over race day (open question Q1).                                                                                                                                                                                                                                                                                                                                                                 |
| D5  | **"Last updated" on every status** (user)                                      | When the operator last set the status. Setting the same status again refreshes the time, so "still closed this morning" shows as fresh. The closure log treats it as one closure. Race day shows the race times instead: an old "open" isn't news then.                                                                                                                                                                                                                                                                                                                                 |
| D6  | **Races: a date plus practice & registration start and end times** (user)      | Racing starts right after practice & registration ends, so no race start time is stored. At most one race a date. The admin sets the times once, then taps dates on a calendar to add or remove races; "every Saturday this month" adds them all at once, for removing a few after.                                                                                                                                                                                                                                                                                                     |
| D7  | **Weather for the track on the front page** (user)                             | Current conditions, rain in the last 24 hours, and a 5-day forecast from Open-Meteo (free, no key, non-commercial use; CC-BY 4.0, so "Weather data by Open-Meteo.com" is linked next to it). Fetched by the browser at the track's coordinates.                                                                                                                                                                                                                                                                                                                                         |
| D8  | **Finding the track page** (user)                                              | A Google map and a "Get directions" button to the track, found by its Google Maps name, "Oak Mountain BMX Track" (user: a bare point can land on the park's pump track), and how to find it in the park. The weather uses the point 33.350202, -86.726911. No waiver (the park handles it) and no loaner bikes (only at our events).                                                                                                                                                                                                                                                    |
| D9  | **Closure log** (user)                                                         | Each closure, its reason, when it started and when it ended.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| D10 | **Copy for Facebook** (user)                                                   | The admin page writes a ready-to-paste post for the current status and for the next race.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| D11 | **Contact** (user)                                                             | Marshall Mooney, Track Operator, 205-586-2863. The Facebook page (Oak Mountain BMX Track) is linked once the user sends its address.                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| D12 | **Track time: America/Chicago**                                                | Race dates and times are stored as the track's local date (`YYYY-MM-DD`) and times (`HH:MM`). "Today" is today in Pelham, whatever the visitor's own time zone.                                                                                                                                                                                                                                                                                                                                                                                                                         |
| D13 | **The logo, as drawn** (user, 2026-12-12)                                      | `public/logo.svg`, traced faithfully from the club's logo, keeping the black 3D walls inside the letters (an earlier trace that removed them looked broken). A white face with black ink; the home-screen icons are made from it.                                                                                                                                                                                                                                                                                                                                                       |
| D14 | **Out, by the user's choice**                                                  | Weekly hours, expected reopening time, "practice only", a QR code sign, a waiver link, other admins (for now).                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| D15 | **`@cloudflare/vite-plugin` pinned to v1**                                     | v2 (released 2026-12-08) reads a new `cloudflare.config.ts` instead of `wrangler.jsonc`; Cloudflare's guides still describe v1, which is maintained (`latest-1`). Move to v2 once the guides catch up.                                                                                                                                                                                                                                                                                                                                                                                  |
| D16 | **Phone first** (user: "very mobile friendly")                                 | Checked at 320–430 px wide: nothing scrolls sideways, every tap target is at least 44 px, inputs are at least 16 px so iPhones don't zoom. On phones the pages are a tab bar along the bottom and the logo shrinks so the status is on the first screen. Add to Home Screen gives an app icon (`manifest.webmanifest`, standalone) that opens to the status. No offline copy: an old "Open" would be worse than no answer. The operator uses /admin in the browser, not the home-screen app.                                                                                            |
| D17 | **Domain: `bmxtrackstatus.com`** (user registered it 2026-12-12)               | The Worker serves both `bmxtrackstatus.com` and `www.bmxtrackstatus.com` as custom domains, set in `wrangler.jsonc` so a deploy connects them. The domain has to be a zone on the user's Cloudflare account. Cloudflare Access covers `/admin` on both.                                                                                                                                                                                                                                                                                                                                 |
| D18 | **Practice has its own control** (user, 2026-12-12)                            | Practice is most Tuesdays, 5–7 pm, announced or cancelled on the day. The admin page sets today's practice on or off, with its times (the usual ones until changed). "Say nothing today" takes either back, as if nothing was announced. The front page shows **Practice tonight!** with the times, or "No practice tonight" while the track stays open; a closure wins over practice, and race day too. The Practice section always says when practice usually is. The status post for Facebook follows. This is not D14's "practice only" status: the track is still open for riding. |
| D19 | **Free clinics before some races** (user, 2026-12-12)                          | Coach Donna runs them, free, no sign-up: new riders come to the clinic, then race the same day; their first race is free, and there are loaner bikes and helmets. A race can have clinic start and end times, ending by the time practice & registration starts; empty means no clinic. Shown on race day, in the next race and the schedule, in a "New to BMX?" panel while a clinic is scheduled, and in the race posts and calendar feed.                                                                                                                                            |
| D20 | **The look** (user approved the mockup, 2026-12-12)                            | Oak Mountain's dark pines behind the status, red-clay dirt in a drawing of the ridge, start hill and rollers, and number-plate yellow for race day and the main buttons; Barlow, with heavy slanted Barlow Condensed headlines. The rider in the drawing shows the day: in the air when open or for practice, off the bike with head down when closed, at the gate on race day. Race dates are drawn as number plates. Desktop puts the status and the next race side by side over a longer track.                                                                                      |
| D21 | **Race schedule page and calendar feed** (user, 2026-12-12)                    | `/schedule` lists every race ahead by month, or shows a month calendar where a race day opens its times. Riders can subscribe to `/calendar.ics` (iPhone/Mac via webcal, or Google Calendar) and their phones keep up as races change; each race is also its own file to add once. The feed keeps a year of past races. Racing has no set end (it depends on how many ride), so an event runs to two hours after racing starts, about right per the user. Phones check about hourly, Google can take up to a day: same-day changes still go on the status page and Facebook.            |
| D22 | **Race names and entry fees** (user, 2026-12-12)                               | A race can have an event name (Gold Cup, Race For Life, ...; empty for a regular local race) and an entry fee in whole dollars (0 is free entry; empty when not set). Set per race in the admin page; shown on the next race, the schedule, the race-day details, the calendar feed and the race posts. The club's points type (single, double, triple) isn't kept.                                                                                                                                                                                                                     |
| D23 | **The admin has its own menu and tabs** (user approved the mockup, 2026-12-12) | In the admin, the site's menu gives way to the admin's own: Today (`/admin`: track status, practice, the next race), Races (`/admin/races`: a month calendar, the next three races, and one race at a time in a sheet: name, times, fee chips, a free-clinic switch) and Posts (`/admin/posts`), with View site back to the public pages. Each tab shows only its own controls. Tapping an open day on the calendar, or Add a race, opens a new race to fill in; nothing is added until it's saved.                                                                                     |
| D24 | **Claude runs the track's social media** (user, 2026-12-12)                    | Claude works as the track's social media manager on Facebook and Instagram: a content strategy and weekly plan, finished posts with graphics and photos (never text alone), posting them, and checking what worked. It's not just practice and race announcements. The operator approves each post from a preview of how it will look, then it posts: no copying and pasting. Grounded in research on professional sports social media (in progress).                                                                                                                                   |

## 3. Open questions

- **Q1.** If the track is closed on a race day (say, rained out), the page shows the
  closure and the race still lists under "Next race". Should it say the race is off?

## 4. Architecture

```
src/        React site: status, weather, races, finding the track, closure log, admin
shared/     Rules both sides use: statuses, track dates and times, race checks,
            the closure log, Facebook posts
worker/     The Cloudflare Worker: /api/* and the race calendar (public, read-only), /admin/api/* (admin)
migrations/ D1 schema
public/     logo.svg
```

**Data (D1):**

- `status_change(id, status, changed_at, changed_by)`: every status the operator sets.
  The latest row is the current status; the log is built from the rest.
- `race(race_date PRIMARY KEY, practice_start, practice_end, clinic_start, clinic_end)`;
  the clinic times are both empty for no clinic.
- `practice(practice_date PRIMARY KEY, practice_start, practice_end, is_on, announced_at, announced_by)`.

**API:**

| Route                            | Who    | What                                                  |
| -------------------------------- | ------ | ----------------------------------------------------- |
| `GET /api/track`                 | anyone | Current status, races from today on, today's practice |
| `GET /api/closures`              | anyone | The closure log                                       |
| `GET /calendar.ics`              | anyone | The race calendar to subscribe to, from a year back   |
| `GET /calendar/{date}.ics`       | anyone | One race, to add once (404 if there's none that day)  |
| `GET /admin/api/me`              | admin  | Who is signed in                                      |
| `POST /admin/api/status`         | admin  | Set the status                                        |
| `POST /admin/api/practice`       | admin  | Practice on or off today, with its times              |
| `POST /admin/api/races`          | admin  | Add races (or change their times) on the given dates  |
| `DELETE /admin/api/races/{date}` | admin  | Remove a race                                         |

Admin calls must send JSON, and a browser `Origin` must be the site itself, so another
site can't make them on the operator's behalf.

## 5. Checklist

- [x] Logo cleaned up and traced (D13)
- [x] Project scaffold: Vite + React + TS, Worker, D1 migration, tests, lint, format
- [x] Shared rules, test-first: statuses and race day, track dates and times, race
      checks, closure log, Facebook posts
- [x] Worker API with Access check, test-first against a real SQLite
- [x] Front page: status (race day!), weather, coming up, contact
- [x] Finding the track page; closure log page
- [x] Admin page: status, races calendar, copy for Facebook
- [x] README: local dev and going live (Cloudflare account, D1, Access, custom domain)
- [x] Phone first (D16): tab bar, fingertip-sized targets, home-screen icon
- [x] Repo on GitHub (`hootocol/oak-mountain-track-status`)
- [x] Live on Cloudflare (user's account) at bmxtrackstatus.com
- [x] Admin sign-in on the live site (Cloudflare Access, `ADMIN_EMAILS`)
- [x] Practice control (D18) and clinics before races (D19)
- [x] New look (D20), race schedule page and calendar feed (D21)
- [x] Race names and entry fees (D22), 2027's loaded from the club's schedule
- [x] 2027 races loaded from the club's schedule (v0.3, page 1; the tentative
      State Championship weekend, Sept 18–19, left off)
- [x] Admin menu and tabs: Today, Races, Posts (D23)
- [ ] Photos & videos library in the admin page (Cloudflare R2; the user turns R2 on)
- [ ] An image on every Facebook post: branded cards, or the operator's photos
- [ ] Post to the track's Facebook Page and Instagram from the admin page (Meta app, Page token)
- [ ] Marketing plan: more racers, new riders through clinics (free clinic, first
      race free, loaner bikes and helmets; don't mention the USA BMX trial
      membership); parent permission for photos of kids. Starting point
      (2026-12-12): 3,703 Facebook followers, about 75 regular riders.
- [ ] Claude drafts the week's posts for the operator to approve
- [ ] Rider questions answered by Claude, on a tight monthly budget

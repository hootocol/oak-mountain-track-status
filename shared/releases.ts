/**
 * The site's releases, newest first, for riders' "What's new" (user,
 * 2026-12-13). Every deploy adds one here and sets the same version in
 * package.json; `npm run deploy` refuses until it does (see CLAUDE.md).
 *
 * The version, decided by Claude at each release: the last number for
 * fixes and small changes, the middle for something new riders can use,
 * the first only if the site is rebuilt. Notes are for riders and families
 * and say the value: what each change means for them, in plain words, a
 * line each, admin features included when riders feel them (user,
 * 2026-12-13).
 */
export interface Release {
  version: string
  /** Track date it went live. */
  date: string
  title: string
  /**
   * What its alert says (D34), for a release with something new: one
   * line that makes sense alone and reads whole on a lock screen
   * (ALERT_BODY_MAX, user 2026-12-31). Without it, the first new thing.
   */
  alert?: string
  newThings?: readonly Change[]
  improved?: readonly Change[]
  fixed?: readonly Change[]
}

/**
 * One change: what it means for riders, and, for anything new, how to use
 * or try it (user, 2026-12-13).
 */
export interface Change {
  what: string
  how?: string
}

/**
 * The site with the release notes open: where a release alert takes a rider
 * who taps it, to see the whole release (user, 2026-12-17).
 */
export const WHATS_NEW_PARAM = 'whats-new'
export const WHATS_NEW_URL = `/?${WHATS_NEW_PARAM}`

export const RELEASES: readonly Release[] = [
  {
    version: '1.29.1',
    date: '2027-01-02',
    title: 'A truer wet-track warning',
    improved: [
      {
        what: 'On a gray, still day, even a light rain near the track now shows "May be wet", since the track stays wet on days that barely dry.',
      },
      {
        what: 'The rain picture at the top of the front page shows rain only for real rain near the track, not a trace of drizzle miles away.',
      },
      {
        what: 'For track staff: the alert that riders are told the track may be wet now comes for light rain on a gray day too, so you know to check the track.',
      },
    ],
  },
  {
    version: '1.29.0',
    date: '2027-01-02',
    title: 'Know when the track may be wet',
    alert:
      'The front page now says when the track may be wet from rain before it opens.',
    newThings: [
      {
        what: 'When rain falls near the track that the forecast missed, the front page says the track may be wet, how much fell and when, so you can skip a muddy trip.',
        how: 'Open the front page after a morning shower: "May be wet" shows in place of Open until the track is checked.',
      },
    ],
    improved: [
      {
        what: 'The track forecast counts the rain that has already fallen near the track today, and knows a gray, still day barely dries the track.',
      },
      {
        what: 'Volunteers: the sign-up asks your home track and zip code, so track staff know who rides here.',
      },
      {
        what: 'For track staff: an alert by early afternoon when tomorrow could go either way, in time to lock the gate, and another when rain soaks the track before it opens.',
      },
      {
        what: 'For track staff: New volunteers and the Volunteers list show how far each lives from the track, with sorting and filters by distance and races helped.',
      },
    ],
  },
  {
    version: '1.28.1',
    date: '2027-01-01',
    title: 'An easier volunteer sign-up',
    improved: [
      {
        what: 'Volunteers: the sign-up form is shorter to scroll, and each race says "Tap if you can help", so picking your races is clear.',
      },
      {
        what: 'Volunteers: once you sign up, the site shows you how to add it to your phone, for a reminder before each race and your races one tap away.',
      },
      {
        what: "On iPhone, the steps to add the site to your Home Screen now match Safari's menu: Share, then More, then Add to Home Screen.",
      },
    ],
  },
  {
    version: '1.28.0',
    date: '2027-01-01',
    title: 'Race leads can help every volunteer',
    improved: [
      {
        what: 'Volunteers: if track staff put you on a race or take you off one, your phone tells you, when you turned on reminders.',
      },
      {
        what: 'For track staff: race leads and admins have a Volunteers list on the Races page to find anyone, fix their details, and put them on or take them off a race or the list.',
      },
    ],
  },
  {
    version: '1.27.12',
    date: '2027-01-01',
    title: 'Sign up to volunteer just once',
    improved: [
      {
        what: 'Signing up to volunteer on an iPhone: fill out the form once, then add the site to your Home Screen, and the app opens already signed up.',
      },
      {
        what: 'Scanning the volunteer QR code now shows just the sign-up form; how to get the app comes after you join.',
      },
    ],
  },
  {
    version: '1.27.11',
    date: '2027-01-01',
    title: 'A test for signing up once',
    improved: [
      {
        what: "For track staff: a short test for the site's operator, to find how a volunteer who signs up in Safari can have their sign-up carried into the app, so nobody fills out the form twice.",
      },
    ],
  },
  {
    version: '1.27.10',
    date: '2027-01-01',
    title: 'Easier to spot how to get the app',
    improved: [
      {
        what: "On an iPhone, the steps for adding the site to your Home Screen sit in a yellow box that beats in time with the bouncing arrow, so it's clear the two go together.",
      },
    ],
  },
  {
    version: '1.27.9',
    date: '2027-01-01',
    title: 'Why volunteers use the app',
    improved: [
      {
        what: 'The volunteer page says why to volunteer from the app: your races are one tap away, and it reminds you before each one.',
      },
    ],
    fixed: [
      {
        what: 'On an iPhone, the yellow arrow showing how to add the site to your Home Screen no longer stays on screen when you scroll the steps away.',
      },
    ],
  },
  {
    version: '1.27.8',
    date: '2027-01-01',
    title: 'The rain the forecasters expect',
    improved: [
      {
        what: 'On an iPhone, adding the site to your Home Screen is now a row of pictures of the taps, with a yellow arrow pointing at the button to start.',
        how: 'Tap the alerts bell, or Remind me before my races on the volunteer page.',
      },
      {
        what: "Signed up to volunteer in Safari and again in the app? Once staff approve the app one, your races come with it, none lost, and there's nothing to delete.",
      },
      {
        what: 'For track staff: New volunteers says when the same number signed up in the app and somewhere else, and Approve and move puts their races together on the one made in the app.',
      },
    ],
    fixed: [
      {
        what: "The Track forecast missed rain the Weather Service's forecasters expected. For the week ahead it now takes the rain and the chance of rain from the Weather Service, so wet days show as likely closed.",
      },
    ],
  },
  {
    version: '1.27.7',
    date: '2027-01-01',
    title: 'Rainy days show up again',
    fixed: [
      {
        what: "The Track forecast could miss a storm the weather models disagreed on. It now goes by the Weather Service's own blend of forecasts, so rainy days show up.",
      },
    ],
  },
  {
    version: '1.27.6',
    date: '2027-01-01',
    title: 'More room at the top',
    improved: [
      {
        what: 'The Volunteer star now floats beside the track status, so the forecast sits higher on your phone.',
      },
      {
        what: "When Moto suggests a bike size, it gives that size's height range beside it.",
      },
    ],
  },
  {
    version: '1.27.5',
    date: '2027-01-01',
    title: 'A better bike size chart',
    improved: [
      {
        what: "Moto's bike size chart has new heights for Expert XL through Pro XXL.",
      },
    ],
  },
  {
    version: '1.27.4',
    date: '2026-12-31',
    title: 'Clinics easier to spot',
    improved: [
      {
        what: "A race's clinic now shows beside its name in the races coming up, so it's easy to spot.",
      },
    ],
  },
  {
    version: '1.27.3',
    date: '2026-12-31',
    title: 'Shorter new volunteers list',
    improved: [
      {
        what: "For track staff: New volunteers is shorter and shows only when someone's waiting.",
      },
    ],
  },
  {
    version: '1.27.2',
    date: '2026-12-31',
    title: 'Shorter volunteer sign-up',
    improved: [
      {
        what: 'Signing up to volunteer is shorter, with one line less to read.',
      },
    ],
  },
  {
    version: '1.27.1',
    date: '2026-12-31',
    title: 'Race crews in one place',
    improved: [
      {
        what: 'For track staff: tapping a race opens its race lead, every crew position to fill and the volunteers who could help, all in one place. Race leads can fill the crew of every race.',
      },
    ],
  },
  {
    version: '1.27.0',
    date: '2026-12-31',
    title: 'Easier volunteer sign-up',
    improved: [
      {
        what: "The Volunteer star on the front page says Click here and is bigger, so it's easy to read on a phone.",
      },
      {
        what: 'Signing up to volunteer is simpler: no name box to work out. Only track staff and race leads see your name and number.',
      },
      {
        what: 'Staging, lining riders up for their motos, is now a job you can pick when you volunteer.',
      },
      {
        what: 'For track staff: a full crew is now 12, with a stager as well as a gate starter.',
      },
    ],
  },
  {
    version: '1.26.0',
    date: '2026-12-31',
    title: 'Volunteer star',
    alert: 'Tap the Volunteer star on the front page to help run races.',
    newThings: [
      {
        what: "Tap the Volunteer star on the front page to help run races: the track needs people at every race. Once you've signed up, the star says My races, to see or change where you're helping.",
        how: 'Open the front page and tap the Volunteer star at the top, next to the track status.',
      },
    ],
    improved: [
      {
        what: 'For track staff: a Volunteer list on the Races tab, to call or email the volunteers with no races coming up, one at a time or as a group.',
      },
    ],
  },
  {
    version: '1.25.0',
    date: '2026-12-31',
    title: 'Volunteer at a race',
    alert: 'Help run races: join the volunteer list and pick your races.',
    newThings: [
      {
        what: 'Help run races: join the volunteer list in a minute, then pick the races you can help at, a month at a time. Every race shows how much help it has.',
        how: 'Tap Volunteer at a race at the bottom of the page, fill in About you, then tap each race you can help at and Save my picks.',
      },
      {
        what: "Volunteers can get a reminder a few days before each race they're helping at, and on the evening before a tap to say they're still coming, so the race lead knows who to expect.",
        how: 'On the volunteer page, tap Remind me before my races. On an iPhone, add the site to your Home Screen first; the page shows how.',
      },
      {
        what: "Volunteers with reminders on hear at once when their race is postponed or cancelled, with its new date when there is one, so they can help on the new date if they're free.",
        how: 'Sign up for a race and tap Remind me before my races. A change to that race comes to the same phone.',
      },
      {
        what: 'Races can now have a free strider clinic, for riders on strider bikes, as well as the free clinic, each with its own times.',
        how: 'Open Schedule: a race with clinics names each one and when it runs, before practice.',
      },
    ],
    improved: [
      {
        what: "Every alert is now short enough to read whole on a phone's lock screen.",
      },
      {
        what: "For track staff: race leads sign in to see their races' crews, with names and numbers to call and jobs to give, and any lead can set who leads each race, on the Races tab.",
      },
      {
        what: 'For track staff: New volunteers on the Races tab, to approve or deny people after they sign up, so nobody waits to help.',
      },
      {
        what: 'For track staff: a Volunteer sign on the Races tab, with a QR code that opens the volunteer page, to print or download.',
      },
      {
        what: 'For track staff: People on the Races tab, to add admins and race leads from the site.',
      },
      {
        what: 'For track staff: an alert when a race in the next 4 days has no race lead, and for race leads, when someone drops out of their race in the last week.',
      },
      {
        what: "For track staff: set each race's clinics on its race sheet, each with its own times and coach.",
      },
      {
        what: 'For track staff: changing the track status now asks first, so a stray tap changes nothing.',
      },
      {
        what: 'For track staff: reload any admin page left open from before this release. Going back to an earlier release of the site breaks the race schedule until this one is put back.',
      },
    ],
  },
  {
    version: '1.24.1',
    date: '2026-12-30',
    title: 'A shorter closure log for track staff',
    improved: [
      {
        what: "For track staff: the Closure log on the admin's Today tab shows one month at a time, with one line per closure, so fixing an old closure is quick however long the log grows.",
      },
    ],
  },
  {
    version: '1.24.0',
    date: '2026-12-30',
    title: 'A year of closures at a glance',
    alert: 'See a year of track closures at a glance, a month at a time.',
    newThings: [
      {
        what: 'See a month of track closures at a glance: each day shows whether the track was closed all day, part of the day, or open, back through the last year.',
        how: 'Open Closure log, then swipe or use the arrows to change the month, and tap a day to see why and when it closed.',
      },
    ],
    improved: [
      {
        what: 'The closure log now lists each closure in one line, by month, with when it ran and how long.',
      },
      {
        what: "For track staff: fix a closure's reason or times, or delete one set by mistake, from the Closure log on the admin's Today tab.",
      },
    ],
  },
  {
    version: '1.23.6',
    date: '2026-12-30',
    title: "Today's status, clearly today's",
    improved: [
      {
        what: "The track status now shows today's date and how long it's been set, so it's clear it's the answer for today.",
      },
      {
        what: "The track forecast now says it's Moto's best guess for the next 7 days.",
      },
    ],
  },
  {
    version: '1.23.5',
    date: '2026-12-29',
    title: 'Gloves for safer riding',
    improved: [
      {
        what: 'What to wear now includes gloves: recommended, not required, they help avoid hand injuries in a fall.',
      },
    ],
    fixed: [
      {
        what: 'Moto no longer says a full-face helmet is required to race. An open-face or full-face helmet is fine; full-face is recommended.',
      },
    ],
  },
  {
    version: '1.23.4',
    date: '2026-12-29',
    title: 'Bike sizes for taller riders',
    fixed: [
      {
        what: "Moto's bike size chart now puts riders from 5'10\" to 6'2\" on a Pro XXXL, and up to 5'10\" on a Pro XXL.",
      },
    ],
  },
  {
    version: '1.23.3',
    date: '2026-12-29',
    title: 'A bike size chart from real riders',
    improved: [
      {
        what: "Ask Moto what size bike a rider needs: it gives the track's height chart, made from real riders, and invites you to try a free loaner at the track.",
      },
    ],
  },
  {
    version: '1.23.2',
    date: '2026-12-29',
    title: 'A clearer answer on bike sizes',
    fixed: [
      {
        what: 'Asked what size bike a rider needs, Moto now explains how BMX bikes are sized, from Micro Mini to Pro XXXXL, then invites you to try a free loaner at the track.',
      },
    ],
  },
  {
    version: '1.23.1',
    date: '2026-12-29',
    title: 'Finding the right size bike',
    improved: [
      {
        what: 'Ask Moto what size bike a rider needs: it explains how BMX bikes are sized and invites you to try a free loaner at the track, the best way to find the right size.',
      },
    ],
  },
  {
    version: '1.23.0',
    date: '2026-12-29',
    title: 'Points for everyone in your moto',
    newThings: [
      {
        what: 'Ask Moto how many points the riders in your moto have, from a photo of the moto sheet: district, Gold Cup in every region, and national standings.',
        how: 'Open Ask Moto, ask "How many points do the riders in my moto have?", send a photo of the moto sheet, then tap your moto if the sheet has more than one.',
      },
      {
        what: 'Moto counts the Gold Cup qualifiers each rider in your moto has raced this season, region by region.',
        how: 'Open Ask Moto, ask "How many Gold Cup qualifiers have my moto\'s riders raced?", and send a photo of the moto sheet.',
      },
      {
        what: 'Ask what each place in your moto is worth in Gold Cup points. Moto asks whether it was a Gold Cup race, and you tap Yes or No.',
        how: 'Open Ask Moto, ask "How many Gold Cup points is each place in my moto worth?", send the moto sheet, then tap Yes or No.',
      },
      {
        what: 'A wheel of everything you can ask Moto: flick through nearly 40 questions and tap the one in the middle to ask it.',
        how: 'Open Ask Moto and flick the list under "Things to ask Moto", then tap the question in the middle.',
      },
    ],
  },
  {
    version: '1.22.10',
    date: '2026-12-24',
    title: 'A screen check for a stuck menu',
    improved: [
      {
        what: 'For track staff: a screen check for phones where the menu gets stuck part way up the screen.',
      },
    ],
  },
  {
    version: '1.22.9',
    date: '2026-12-23',
    title: "Moto's Santa hat",
    improved: [
      {
        what: 'Moto wears a Santa hat from December 22 through Christmas Day.',
      },
    ],
  },
  {
    version: '1.22.8',
    date: '2026-12-23',
    title: 'Santa flies at noon',
    improved: [
      {
        what: 'Santa now flies over the front page from noon on Christmas Eve, and the starry night sky still comes out at 5 pm.',
      },
    ],
  },
  {
    version: '1.22.7',
    date: '2026-12-22',
    title: 'A truer track forecast',
    fixed: [
      {
        what: 'The track forecast no longer counts the same storm twice, so it stops holding the track closed days after it should dry, and a cold day is now 40° and under.',
      },
    ],
  },
  {
    version: '1.22.6',
    date: '2026-12-22',
    title: 'No practice, said right',
    fixed: [
      {
        what: "With the track closed, the no-practice alert now says it's closed and why, not that it's open for riding, and the front page says there's no practice.",
      },
    ],
  },
  {
    version: '1.22.5',
    date: '2026-12-22',
    title: 'Fence clips are real motion',
    fixed: [
      {
        what: "A fence clip now shows and alerts only when a camera caught motion, never for a montage of the camera's photos.",
      },
    ],
  },
  {
    version: '1.22.4',
    date: '2026-12-22',
    title: 'Your privacy, in plain words',
    improved: [
      {
        what: 'A Privacy page, linked at the bottom of every page, says in plain words what the site keeps and why.',
      },
      {
        what: 'For track staff: a test fence alert now sends only a Live View you saved in the Blink app, or a clip recorded while fence alerts were on, never riders on the open track.',
      },
    ],
  },
  {
    version: '1.22.3',
    date: '2026-12-22',
    title: 'Visitors counted right',
    fixed: [
      {
        what: "For track staff: the admin page's visitor counts no longer count someone again each time they reopen the site, and each admin counts once on the admin pages.",
      },
    ],
  },
  {
    version: '1.22.2',
    date: '2026-12-22',
    title: 'Track photos stay up',
    fixed: [
      {
        what: "A camera's photo of the track could go missing for a few minutes before its next one came. The next photo now comes first.",
      },
      {
        what: 'Tapping a "Something\'s new" alert with the status page already open on your phone now shows what\'s new.',
      },
      {
        what: 'For track staff: tapping a fence alert now opens its camera clip, even when the site is already open on your phone.',
      },
    ],
  },
  {
    version: '1.22.1',
    date: '2026-12-21',
    title: 'Moto knows more',
    improved: [
      {
        what: 'New to BMX? Ask Moto "I\'m new here, what should I know?" for what to wear, the free clinics, the free loaner bikes and helmets, and the race series you can grow into.',
      },
      {
        what: 'Moto explains your moto sheet by what to do in the race: your bike number, your moto, your lane in each moto, and how to make the main.',
      },
      {
        what: 'Moto explains every way a bike number is given, from your default number to district, state, Gold Cup and national plates.',
      },
      {
        what: 'Moto keeps up to 4 moto sheet photos in one conversation.',
      },
    ],
    fixed: [
      {
        what: "Moto said every race costs $10. Only local single point races do; the race schedule shows each race's fee.",
      },
      {
        what: 'Moto no longer says a bike number must match your membership number.',
      },
    ],
  },
  {
    version: '1.22.0',
    date: '2026-12-21',
    title: 'Tap your moto',
    newThings: [
      {
        what: 'Moto shows your moto sheet photo with each moto outlined: tap yours, and Moto answers about that moto.',
        how: 'Open Ask Moto, ask "How many points is each place worth in my class?", send a photo of a sheet with several motos, then tap your moto on the photo or its button below.',
      },
    ],
    improved: [
      {
        what: 'A moto sheet photo taken sideways or upside down is turned upright and read right.',
      },
    ],
  },
  {
    version: '1.21.3',
    date: '2026-12-20',
    title: 'Every place, every point',
    fixed: [
      {
        what: 'Ask Moto what a place is worth and it lists every place in the race with its points, rider points already added in, so a win at a double shows its full points.',
      },
    ],
  },
  {
    version: '1.21.2',
    date: '2026-12-20',
    title: 'Points at any race',
    improved: [
      {
        what: 'Ask Moto what a place is worth and it asks whether the race was single, double, triple or quadruple points, with a button for each, then gives the points for that race.',
      },
    ],
    fixed: [
      {
        what: 'Moto now reads every class in a photo of a whole page of moto sheets; the last class on a full page could be left out before.',
      },
    ],
  },
  {
    version: '1.21.1',
    date: '2026-12-20',
    title: "Moto's daily limits",
    improved: [
      {
        what: "For track staff: raise Moto's daily limits on the Questions tab, for today or from now on, and get an alert when the site or one person nears today's limit.",
      },
      {
        what: 'For track staff: the top of the admin page gathers what needs you into one band, and the Races tab lists postponed races not made up yet.',
      },
      {
        what: 'For track staff: the Next race card is off the Today tab, since races have their own tab.',
      },
    ],
  },
  {
    version: '1.21.0',
    date: '2026-12-20',
    title: 'What each place is worth',
    newThings: [
      {
        what: 'Ask Moto what each place in a class is worth: send a photo of the moto sheet, and Moto gives the points for 1st through 8th for any rider on it, plus their points for each rider in the class.',
        how: 'Open Ask Moto, ask "How many points is each place worth in my class?" and send a photo of the moto sheet when Moto asks.',
      },
    ],
    fixed: [
      {
        what: "Moto now knows a Girls Expert on a moto sheet, so it can say whether a win over her counts toward moving up, and no longer says she wasn't read.",
      },
    ],
  },
  {
    version: '1.20.0',
    date: '2026-12-20',
    title: 'Would a win count toward moving up?',
    newThings: [
      {
        what: 'Ask Moto whether a win would count toward moving up: send a photo of the moto sheet, and Moto says for each Novice and Intermediate whether a win in that class would count, and why.',
        how: 'Open Ask Moto, ask "Would a win in my class count toward moving up?" and send a photo of the moto sheet when Moto asks.',
      },
    ],
  },
  {
    version: '1.19.15',
    date: '2026-12-20',
    title: 'A shorter admin page',
    improved: [
      {
        what: "For track staff: the admin Today tab folds into sections, each a heading and a line saying what's inside. Tap a heading to open it; your phone remembers which are open.",
      },
      {
        what: 'For track staff: long explanations on the admin page sit behind About this, and Forecast accuracy on the Forecast tab folds to how the forecast did this month.',
      },
    ],
  },
  {
    version: '1.19.14',
    date: '2026-12-20',
    title: 'Why each forecast day says what it does',
    improved: [
      {
        what: 'For track staff: the admin Next 7 days are a row of days like the front page. Tap one to see why Moto predicts it, with the rain, warmth, sun and wind, and to set it. A pencil marks a day you set.',
      },
    ],
  },
  {
    version: '1.19.13',
    date: '2026-12-20',
    title: 'Longer fence alert pauses',
    improved: [
      {
        what: 'For track staff: fence alerts can be paused for 1 to 8 hours with one slider and a Pause button, under Fence alerts on the admin Today tab. While paused, the button turns into Unpause.',
      },
    ],
  },
  {
    version: '1.19.12',
    date: '2026-12-19',
    title: 'Moto sheet reading on iPhones',
    fixed: [
      {
        what: "While Moto reads a moto sheet photo, the yellow line now sweeps down the photo on iPhones too, so it's clear Moto is working.",
      },
    ],
  },
  {
    version: '1.19.11',
    date: '2026-12-19',
    title: 'Clearer fence alerts box',
    improved: [
      {
        what: 'For track staff: the box under the track status now reads "Fence alerts and clips while closed", since it turns them on only when the track is closed.',
      },
    ],
  },
  {
    version: '1.19.10',
    date: '2026-12-19',
    title: 'Fence clips you can watch',
    improved: [
      {
        what: 'A fence alert now waits until its clip is ready to watch, so tapping it plays the clip. It still comes within a few minutes if the clip is slow to arrive.',
      },
      {
        what: "For track staff: the test fence alert's clip stays in the camera pane under Fence alert clips, marked as a test, so it can be watched again after it's closed.",
      },
    ],
  },
  {
    version: '1.19.9',
    date: '2026-12-19',
    title: 'Fence alerts, sooner',
    improved: [
      {
        what: 'Fence alerts come about a minute sooner after a camera catches someone at the locked-up track.',
      },
    ],
  },
  {
    version: '1.19.8',
    date: '2026-12-19',
    title: 'Fence alerts, tested for real',
    improved: [
      {
        what: 'For track staff: Send a test fence alert now goes to every phone with fence alerts ticked, as a real one does, and opens the site with the clip.',
      },
    ],
  },
  {
    version: '1.19.7',
    date: '2026-12-19',
    title: 'Track photos at night',
    improved: [
      {
        what: "The camera button is always there now. At night the evening's last photos stay up, each saying when it was taken, until the cameras take new ones after 6 am.",
      },
      {
        what: 'Fence alerts are shorter, so the whole alert fits on your phone.',
      },
      {
        what: 'For track staff: Send me a test fence alert now reads like a real one, and tapping it shows the clip.',
      },
    ],
  },
  {
    version: '1.19.6',
    date: '2026-12-18',
    title: 'Fence alerts find the clips, really',
    fixed: [
      {
        what: "The last fix didn't fully work: the site still couldn't read the cameras' clips, so no fence alert would have gone. It reads them now, so an alert comes with its clip when someone's at the locked track.",
      },
      {
        what: 'For track staff: Send me a test fence alert now finds the clips the cameras have recorded.',
      },
    ],
  },
  {
    version: '1.19.5',
    date: '2026-12-18',
    title: 'Fence alerts, looked into',
    improved: [
      {
        what: "For track staff: when Send me a test fence alert finds no clip, the site notes what Blink's clip list held, without its contents, to find why.",
      },
    ],
  },
  {
    version: '1.19.4',
    date: '2026-12-18',
    title: 'Fence alerts find the clips',
    fixed: [
      {
        what: "The site couldn't read the cameras' clips, so no fence alert would have gone. It reads them now, so an alert comes with its clip when someone's at the locked track.",
      },
      {
        what: 'For track staff: Send me a test fence alert said no camera had a clip when they did. It finds them now.',
      },
    ],
  },
  {
    version: '1.19.3',
    date: '2026-12-18',
    title: 'Fence alerts, tried out',
    improved: [
      {
        what: "For track staff: Send me a test fence alert, on the Fence alerts card, sends your own phone a fence alert with a camera's clip, so you can see what riders will. Nobody else gets it.",
      },
    ],
  },
  {
    version: '1.19.2',
    date: '2026-12-18',
    title: 'Fresher track photos, more reliably',
    fixed: [
      {
        what: "When several cameras needed a new photo at once, some didn't get one. They're now asked one at a time, the cameras on the site first.",
      },
    ],
  },
  {
    version: '1.19.1',
    date: '2026-12-18',
    title: 'Fresher track photos',
    improved: [
      {
        what: "During the day, a camera that hasn't taken a photo in 3 hours is asked for a new one, so its photo comes back on the site sooner.",
        how: 'Tap the track photos at the top of any page.',
      },
    ],
  },
  {
    version: '1.19.0',
    date: '2026-12-18',
    title: 'Alerts when someone is at the locked track',
    improved: [
      {
        what: "You can now get an alert, with the camera's clip, when someone is at the track while it's locked up, and watch the last 7 days of those clips with the track photos.",
        how: 'Tap the bell at the top, tick "Someone\'s at the track while it\'s locked up, with the camera clip", then tap Turn on alerts (or Save changes).',
      },
      {
        what: "For track staff: Fence alerts run while the track is closed, or nightly once switched on. Every admin tab says whether they're on; Today has the pause, Turn off and the cameras that alert.",
      },
    ],
  },
  {
    version: '1.18.2',
    date: '2026-12-18',
    title: 'Camera clip check, fixed',
    fixed: [
      {
        what: "For track staff: Check motion clips listed only an old clip. It now reads Blink's current list of clips.",
      },
    ],
  },
  {
    version: '1.18.1',
    date: '2026-12-18',
    title: 'A check for camera clips',
    improved: [
      {
        what: "For track staff: Check motion clips, under Track cameras on the admin's Today tab, tests whether Blink lets the site get clips and their alert setting. It changes nothing on Blink.",
      },
    ],
  },
  {
    version: '1.18.0',
    date: '2026-12-18',
    title: 'A smarter track forecast',
    improved: [
      {
        what: "The track forecast now adds up all the recent rain, counts heavier rain as taking longer to dry, and dries the track faster on sunny, windy or warm days, so it's more realistic after a soaking.",
      },
      {
        what: 'A rain chance of 50% or more now counts as rain in the forecast, instead of being left out.',
      },
      {
        what: 'Moto can explain exactly how the track forecast is worked out, and why a day got its chance.',
        how: 'Tap Moto in the corner and ask, "How do you work out the track forecast?"',
      },
    ],
  },
  {
    version: '1.17.1',
    date: '2026-12-18',
    title: 'Track photos slide up',
    improved: [
      {
        what: 'Track photos slide up from the bottom, like the other screens, and you can drag them down to close.',
      },
    ],
    fixed: [
      {
        what: 'On some iPhones, a white strip showed under the photos.',
      },
    ],
  },
  {
    version: '1.17.0',
    date: '2026-12-18',
    title: 'Track photos at the top of every page',
    improved: [
      {
        what: 'Photos of the track open from the camera at the top of every page, whenever the cameras have a recent one.',
      },
      {
        what: 'Tapping a phone alert shows all of it, even when your phone cut it short.',
      },
      {
        what: 'Send feedback is a small icon at the top of each page, and Let us know what you think is at the bottom.',
      },
      {
        what: 'For track staff: each camera takes one line on the admin page, with Off, Admin and Site, and Check for new photos.',
      },
      {
        what: "For track staff: the admin's problem list no longer shows a rain check that the next one made up for.",
      },
    ],
  },
  {
    version: '1.16.4',
    date: '2026-12-18',
    title: 'Track cameras: why Blink says no',
    improved: [
      {
        what: "For track staff: when Blink turns down a browser sign-in, the site keeps Blink's reason, so the cause can be found.",
      },
    ],
  },
  {
    version: '1.16.3',
    date: '2026-12-18',
    title: 'Track cameras: sign in with a browser',
    improved: [
      {
        what: 'For track staff: Track cameras can now sign in to Blink through your own browser on a computer, and says straight away whether the photos can work.',
      },
      {
        what: 'For track staff: when Blink blocks the sign-in, the admin page says so instead of saying the password is wrong.',
      },
    ],
  },
  {
    version: '1.16.2',
    date: '2026-12-18',
    title: 'Track camera photos on hold',
    improved: [
      {
        what: "For track staff: photos from the track's cameras are on hold. Blink isn't letting the site sign in.",
      },
    ],
  },
  {
    version: '1.16.1',
    date: '2026-12-18',
    title: 'Track camera wording',
    improved: [
      {
        what: 'For track staff: wording for photos from the track cameras.',
      },
    ],
  },
  {
    version: '1.16.0',
    date: '2026-12-18',
    title: 'Track cameras for staff',
    improved: [
      {
        what: "For track staff: a Track cameras section on the admin page's Today tab, to sign in to Blink.",
      },
    ],
  },
  {
    version: '1.15.3',
    date: '2026-12-17',
    title: 'Coach Donna on the site',
    improved: [
      {
        what: 'Coach Donna Loebler, a USA BMX Certified Coach, is in Contact at the bottom of the home page with her phone number, and Moto mentions her when you ask about training or coaching.',
      },
    ],
  },
  {
    version: '1.15.2',
    date: '2026-12-17',
    title: 'A cleaner conversation',
    improved: [
      {
        what: "Moto's answers are cleaner, without a Read it to me button under each one. Your phone can still read any page aloud with its own settings.",
      },
    ],
  },
  {
    version: '1.15.1',
    date: '2026-12-17',
    title: 'Dressed to ride',
    fixed: [
      {
        what: "The site and Moto now say it plainly: wear long sleeves, long pants and closed-toed shoes every time you ride, for safety. They're required at races and other sanctioned events.",
      },
    ],
  },
  {
    version: '1.15.0',
    date: '2026-12-17',
    title: 'Wind in the forecast',
    newThings: [
      {
        what: 'Moto can now tell you how windy the next five days will be at the track, including the gusts that push riders around on the jumps.',
        how: 'Tap Ask Moto and ask, say, "How windy will it be on Saturday?"',
      },
    ],
    improved: [
      {
        what: 'Ask Moto about tire pressure and it gives the range riders really run: 65 to 90 PSI, within the limits printed on your tire.',
      },
    ],
    fixed: [
      {
        what: "On an iPhone, the page no longer shows through the keyboard while you ask Moto a question, and Moto's buttons at the top stay in view while you type.",
      },
    ],
  },
  {
    version: '1.14.9',
    date: '2026-12-17',
    title: 'Simpler buttons',
    improved: [
      {
        what: "Every pane now closes with a simple X, and Moto's round arrow at the top starts a fresh conversation.",
      },
    ],
  },
  {
    version: '1.14.8',
    date: '2026-12-17',
    title: 'A clean screen for Moto',
    fixed: [
      {
        what: 'On an iPhone, the page behind Moto no longer shows through the keyboard while you type, and stays put while Moto is open.',
      },
    ],
  },
  {
    version: '1.14.7',
    date: '2026-12-17',
    title: 'Clearer motos, cleaner screens',
    fixed: [
      {
        what: 'Moto now explains combined classes the right way round: younger riders are moved up to race with older ones, and a rider 16 or under is never moved down.',
      },
      {
        what: 'On an iPhone, the page no longer shows through the keyboard while you ask Moto a question.',
      },
    ],
    improved: [
      {
        what: "For the track staff: the list of site problems now sits on the admin's Today tab only, not at the top of every tab.",
      },
    ],
  },
  {
    version: '1.14.6',
    date: '2026-12-17',
    title: 'Distances from your start',
    improved: [
      {
        what: "Ask Moto about drive times or distances and its answer starts with where they're from: the town you named, like Houston, TX, or else Oak Mountain BMX.",
      },
    ],
  },
  {
    version: '1.14.5',
    date: '2026-12-17',
    title: 'The whole story',
    improved: [
      {
        what: "Tap an alert about something new on the site and it opens straight to What's new, so you can see everything that changed.",
      },
      {
        what: "Every answer from Moto about drive times or distances now says where they're measured from, and how to ask from your own town.",
      },
    ],
  },
  {
    version: '1.14.4',
    date: '2026-12-17',
    title: 'Drive times, from where?',
    improved: [
      {
        what: "When Moto gives a drive time or distance, it now says where it's from: Oak Mountain BMX, unless you said where you're starting. To get times from somewhere else, name the town in your question.",
      },
    ],
  },
  {
    version: '1.14.3',
    date: '2026-12-17',
    title: 'Asking Moto on an iPhone',
    fixed: [
      {
        what: "With the keyboard up on an iPhone, Moto's pane now fills the screen above it; before, part of the page behind could show through.",
      },
      {
        what: 'Your newest message with Moto stays in view just above the box, even as the keyboard opens.',
      },
    ],
    improved: [
      {
        what: "The box you type in is simpler, like texting: just the send arrow, once you've typed something.",
      },
    ],
  },
  {
    version: '1.14.2',
    date: '2026-12-17',
    title: 'Moto, more like texting',
    improved: [
      {
        what: "Asking Moto works more like texting on a phone: the send arrow sits inside the box once you've typed something, and the newest message always shows just above the box.",
      },
      {
        what: 'You can see at a glance when Moto is working on an answer: a yellow light sweeps across the box and Moto says "Thinking…".',
      },
      {
        what: 'Change your last question by tapping the pencil beside it.',
      },
    ],
  },
  {
    version: '1.14.1',
    date: '2026-12-17',
    title: 'Whole alerts',
    fixed: [
      {
        what: 'Tap an alert and the site now shows the whole message at the top of the page, even when your phone cut it short. Before, the rest of a long alert was lost once you tapped it.',
      },
    ],
  },
  {
    version: '1.14.0',
    date: '2026-12-17',
    title: 'Talk with Moto like a text conversation',
    newThings: [
      {
        what: "Ask Moto now reads like a text conversation: your questions on the right, Moto's answers on the left, and follow-ups flow on below, so it's easy to see what you already asked.",
        how: 'Tap Moto in the corner, ask a question, then ask a follow-up in the box at the bottom.',
      },
      {
        what: 'Start fresh any time with New conversation, so Moto forgets the last topic and takes your next question on its own.',
        how: 'In Ask Moto, tap the pencil button beside Close.',
      },
    ],
    improved: [
      {
        what: 'Moto remembers more of a conversation: your last 8 questions and answers instead of 4, so long follow-ups stay on track.',
      },
      {
        what: 'Your question shows the moment you send it, with dots while Moto writes, and Read it to me is under every answer.',
      },
      {
        what: 'A moto sheet you send shows in the conversation as a photo.',
      },
      {
        what: 'A conversation left for 2 hours starts fresh the next time you open Ask Moto.',
      },
    ],
  },
  {
    version: '1.13.7',
    date: '2026-12-17',
    title: 'A clearer question to try',
    improved: [
      {
        what: 'The new Ask Moto suggestion now reads "Why was I put in that moto?" Moto asks for a photo of your moto sheet and explains how your class was built.',
        how: 'Open Ask Moto and tap the suggestion when it shows, or type it in.',
      },
    ],
  },
  {
    version: '1.13.6',
    date: '2026-12-17',
    title: 'A new question to try',
    improved: [
      {
        what: 'Ask Moto now suggests "Why did I get put in this moto?" Moto asks for a photo of your moto sheet and explains how your class was built.',
        how: 'Open Ask Moto and tap the suggestion when it shows, or type it in.',
      },
    ],
  },
  {
    version: '1.13.5',
    date: '2026-12-16',
    title: 'Gold Cup answers fixed',
    fixed: [
      {
        what: 'Ask Moto what it takes to race the Gold Cup championship and it now says anyone can race the Finals; the qualifiers count toward the standings and Gold Cup plates.',
      },
    ],
  },
  {
    version: '1.13.4',
    date: '2026-12-16',
    title: 'Moto follows you to another race, and the Gold Cup',
    fixed: [
      {
        what: 'Ask Moto about another race in the same conversation and send its moto sheet: Moto now explains that race, instead of going back to the first one.',
      },
      {
        what: 'Moto no longer says you have to qualify to race the Gold Cup Finals. Anyone can race them; the qualifiers count toward the Gold Cup plates.',
      },
    ],
  },
  {
    version: '1.13.3',
    date: '2026-12-16',
    title: 'Moto explains bigger move-ups',
    fixed: [
      {
        what: "Moto now explains how a rider ends up more than one age group up, like a 13 Expert racing 15 Experts, instead of saying the rulebook doesn't cover it.",
      },
      {
        what: 'When Moto asks for another moto sheet, it now gives its whole explanation first, instead of only asking for the sheet.',
      },
    ],
  },
  {
    version: '1.13.2',
    date: '2026-12-16',
    title: 'Moto reads any moto sheet',
    fixed: [
      {
        what: 'Moto now explains a moto sheet from any track and any year, instead of saying it has to be from Oak Mountain.',
      },
      {
        what: 'Moto now points out every rider who was moved into a class from another age group, without missing any.',
      },
    ],
  },
  {
    version: '1.13.1',
    date: '2026-12-16',
    title: 'Moto asks for the sheet sooner',
    improved: [
      {
        what: "Ask Moto anything about a moto, like why your rider is in it, who's in it or what lane they have, and it asks for the moto sheet right away to give you the real answer.",
      },
    ],
  },
  {
    version: '1.13.0',
    date: '2026-12-16',
    title: 'Moto explains how motos were made',
    newThings: [
      {
        what: 'Moto can now explain why your rider was combined into another class or moved up: when it needs the moto sheet, it asks for a photo of it, says what it sees, and walks you through it.',
        how: 'Tap Ask Moto and ask why, like "Why did my son race the 14 Experts?". When Moto asks for a sheet, tap its Add button under the answer and take a straight photo of the whole class on the posted sheet.',
      },
    ],
  },
  {
    version: '1.12.3',
    date: '2026-12-16',
    title: 'A simpler note when the signal drops',
    improved: [
      {
        what: "When the site can't refresh, the note above the forecast now offers just Try again, without a Call button.",
      },
    ],
  },
  {
    version: '1.12.2',
    date: '2026-12-16',
    title: 'The right rider, every time',
    fixed: [
      {
        what: "Rider points no longer mixes up riders who share a name: a rider's national and age group places are matched by their USA BMX number, or by name only when their age fits.",
      },
    ],
  },
  {
    version: '1.12.1',
    date: '2026-12-16',
    title: 'Every rider their own card',
    fixed: [
      {
        what: 'Two riders with the same name, like a John Mooney in Alabama and one in California, now get their own cards on Rider points instead of sharing one.',
      },
    ],
  },
  {
    version: '1.12.0',
    date: '2026-12-16',
    title: 'Clinic dates at a tap',
    newThings: [
      {
        what: 'See the clinic dates now shows only the races with a free clinic, so a new rider finds one in a glance.',
        how: 'On Track status, under New to BMX?, tap See the clinic dates. On Race schedule, tap Clinics only to see every race again.',
      },
    ],
    improved: [
      {
        what: 'The button that clears your question to Moto is now a small X, out of the way of your words.',
      },
      {
        what: "The track's staff now see right away when part of the site stops working, like the weather or standings reads, so it's fixed sooner.",
      },
    ],
  },
  {
    version: '1.11.1',
    date: '2026-12-16',
    title: 'Moto learns from the track',
    improved: [
      {
        what: 'When Moto gets something wrong, the track can now teach it the right answer once, and Moto uses it in every answer after.',
        how: 'For track staff: on the admin page, open Questions and use Teach Moto.',
      },
    ],
  },
  {
    version: '1.11.0',
    date: '2026-12-16',
    title: 'Races within your drive',
    newThings: [
      {
        what: 'Ask Moto where you can race within a drive of any town, and it lists every track in range, nearest first, with its races on your dates and the nationals nearby.',
        how: 'Tap Ask Moto and ask, say, "Where can I race within 4 hours of Nashville in March?"',
      },
    ],
    improved: [
      {
        what: "Moto's drive times are now worked out from where each track is, not guessed (they're still rough), and its list of tracks stays current as tracks open, close or move.",
      },
    ],
    fixed: [
      {
        what: 'Moto no longer left nearby tracks, like Oak Mountain and Derby City, out of trips from Nashville.',
      },
      {
        what: 'Moto no longer promises to remember things between chats, and it stands by an answer that was right when told it was wrong.',
      },
    ],
  },
  {
    version: '1.10.8',
    date: '2026-12-16',
    title: 'Races on your trip',
    improved: [
      {
        what: "Going somewhere? Moto now reminds you it can find BMX races near where you're traveling, on the dates you're there.",
        how: "Tap Ask Moto and tell it where and when you're going.",
      },
    ],
  },
  {
    version: '1.10.7',
    date: '2026-12-16',
    title: 'Standings, twice as fast',
    improved: [
      {
        what: 'Every past season of standings, back to 2017, now loads twice as fast, so Rider points and Moto will have them all by about midnight tonight.',
      },
    ],
  },
  {
    version: '1.10.6',
    date: '2026-12-16',
    title: 'A tidier Moto bubble',
    fixed: [
      {
        what: "Moto's speech bubble now fits its words, without a gap beside them when a line wraps.",
      },
    ],
  },
  {
    version: '1.10.5',
    date: '2026-12-16',
    title: 'Ask Moto about standings',
    improved: [
      {
        what: "Moto now reminds you it can look up any rider's points and standings, and suggests a standings question to try.",
        how: 'Tap Ask Moto and try "Who leads the Alabama district standings?"',
      },
    ],
  },
  {
    version: '1.10.4',
    date: '2026-12-16',
    title: 'Every season, sooner',
    improved: [
      {
        what: 'Every past season of standings, back to 2017, is loading today instead of one a night, so Rider points and Moto will have them all by tomorrow morning.',
      },
    ],
  },
  {
    version: '1.10.3',
    date: '2026-12-16',
    title: 'Moto, easier to talk to',
    improved: [
      {
        what: "Moto's question box wraps a long question over lines, so you can fix any word on a phone. Change question puts your last question back in the box, and Clear empties it.",
        how: 'Ask Moto a question, then tap Change question under the answer.',
      },
      {
        what: "Moto remembers your conversation for the rest of the day, even after you close it or open a rider's card, so a follow-up question builds on the last.",
      },
      {
        what: "When two riders share a name, Moto lists them with their class and district, and where they're from when USA BMX shows it, and asks which one you mean.",
      },
    ],
    fixed: [
      {
        what: 'Rider points and Moto now have every place on a district list, not just the top 25. The full lists load again overnight.',
      },
      {
        what: "Moto answers when a rider's name is misspelled, showing riders with the same last name, instead of saying it couldn't get an answer.",
      },
    ],
  },
  {
    version: '1.10.2',
    date: '2026-12-15',
    title: 'Easier rider points',
    improved: [
      {
        what: "On Rider points, after picking a rider from several with the same name, your phone's Back button now goes back to the list, and so does the Back to the riders found button above the card.",
      },
      {
        what: "A rider's card on Rider points is calmer: the name is a plain heading instead of a big yellow banner.",
      },
    ],
  },
  {
    version: '1.10.1',
    date: '2026-12-15',
    title: 'Every NAG list in Moto',
    fixed: [
      {
        what: 'Moto now looks up every national age group (NAG) list, cruisers and girls included, like the 15 Cruiser top 10. Before, it said it could only find 10 Boys and 9 Girls.',
      },
    ],
  },
  {
    version: '1.10.0',
    date: '2026-12-15',
    title: 'Rider points',
    newThings: [
      {
        what: "Look up any rider's USA BMX points: their district, Gold Cup, national age group and national rankings, together on one page, for this season or past ones. Updated every night.",
        how: "Open Rider points in the menu and type a rider's name. If more than one rider has it, pick yours from the list.",
      },
      {
        what: 'Ask Moto about the standings, like who was second in 10 Boys last year or where a rider ranks this season, and Moto looks it up.',
        how: 'Tap Moto and ask about a rider by name, then tap the button under the answer to see their card.',
      },
    ],
  },
  {
    version: '1.9.67',
    date: '2026-12-15',
    title: 'Postponing in one step',
    improved: [
      {
        what: 'For track staff: Postpone now opens the makeup race with the same boxes as adding a race. Pick the new date and set its times, fee and the rest, then tap Postpone the race to do it all at once.',
      },
    ],
  },
  {
    version: '1.9.66',
    date: '2026-12-15',
    title: 'Times for a makeup race',
    improved: [
      {
        what: 'For track staff: postponing a race to a new date now opens the makeup race, the same as any race, so you can set its practice times and the rest. The postponed race keeps its own.',
      },
    ],
  },
  {
    version: '1.9.65',
    date: '2026-12-15',
    title: 'Asking before a race is called off',
    improved: [
      {
        what: 'For track staff: cancelling or removing a race now asks first, and says whether riders will be told.',
      },
    ],
    fixed: [
      {
        what: "For track staff: on an iPhone, a race's date, start and end boxes now line up with the buttons instead of sticking out.",
      },
    ],
  },
  {
    version: '1.9.64',
    date: '2026-12-15',
    title: 'A tidier postpone box',
    fixed: [
      {
        what: 'For track staff: on an iPhone, the new date box for a postponed race now lines up with the buttons under it instead of sticking out.',
      },
    ],
  },
  {
    version: '1.9.63',
    date: '2026-12-15',
    title: 'Clearer race buttons',
    improved: [
      {
        what: 'For track staff: a race\'s buttons now say what they do. "Don\'t save" closes it with nothing changed, and "Remove from schedule" sits apart, so neither is mistaken for "Cancel the race".',
      },
    ],
  },
  {
    version: '1.9.62',
    date: '2026-12-15',
    title: 'Tidier staff pages',
    fixed: [
      {
        what: 'For track staff: the Posts, Photos, Feedback and Questions pages now start at the top of the screen instead of halfway down.',
      },
    ],
  },
  {
    version: '1.9.61',
    date: '2026-12-15',
    title: 'Keeping Moto for riders',
    improved: [
      {
        what: 'For track staff: the Questions page now shows who used Moto today, as Person 1, Person 2 and so on, with a note when it looks like a script rather than a rider. Nobody is named, and only for the day.',
      },
      {
        what: 'For track staff: a Cancel button beside Save closes a race without saving your changes.',
      },
    ],
  },
  {
    version: '1.9.60',
    date: '2026-12-15',
    title: 'A thermometer you can see',
    fixed: [
      {
        what: 'On a cold, cloudy day the thermometer in the weather picture now shows in front of the cloud instead of disappearing into it.',
      },
    ],
  },
  {
    version: '1.9.59',
    date: '2026-12-15',
    title: 'Races that read in order',
    improved: [
      {
        what: "Each race now reads in order: the date, then the race's name (or Local race), then its points and entry fee. Races further down the front page show their points beside the date.",
      },
    ],
    fixed: [
      {
        what: 'On a computer screen, the weather picture fades softly at its edges instead of ending in a hard line.',
      },
    ],
  },
  {
    version: '1.9.58',
    date: '2026-12-15',
    title: 'Clearer no-practice nights',
    improved: [
      {
        what: 'On a night with no practice, "No practice tonight" now stands out in yellow under the big Open, so nobody comes expecting practice.',
      },
      {
        what: 'Share the site on Facebook and the link now shows Moto waving hello.',
      },
    ],
  },
  {
    version: '1.9.57',
    date: '2026-12-15',
    title: 'Tidier front page',
    improved: [
      {
        what: "The front page's next race also gets the red, striped plate when it's postponed.",
      },
    ],
    fixed: [
      {
        what: 'On a computer screen, the weather picture now sits beside Open or Closed instead of behind the next race.',
      },
    ],
  },
  {
    version: '1.9.56',
    date: '2026-12-15',
    title: 'Makeup races, clearly marked',
    improved: [
      {
        what: 'Makeup races now say so everywhere: on the calendar, the front page, the schedule, alerts and Moto, each with the race it makes up, so nobody mistakes one for an extra race.',
      },
      {
        what: "A postponed race's date now has a red, striped plate on the schedule, so it stands out.",
      },
      {
        what: 'For track staff: makeup races are no longer sent to USA BMX, since USA BMX keeps the race they make up.',
      },
    ],
    fixed: [
      {
        what: "On the schedule, a postponed or cancelled race's date sits beside its plate again instead of drifting to the middle.",
      },
    ],
  },
  {
    version: '1.9.55',
    date: '2026-12-15',
    title: 'A simpler Moto',
    improved: [
      {
        what: "Moto's question box is simpler: the microphone and Talk to Moto are gone. To ask out loud, tap the microphone on your phone's keyboard, which hears you better. Moto can still read its answers to you.",
      },
    ],
  },
  {
    version: '1.9.54',
    date: '2026-12-15',
    title: 'USA BMX, both ways',
    improved: [
      {
        what: "For track staff: the USA BMX card on Races now counts both ways. Tap a count to see the races, send yours one at a time and watch each go, or cancel a race on USA BMX that isn't on our calendar.",
      },
      {
        what: 'For track staff: make-up races for a postponed race stay off USA BMX, and a postponed race keeps its USA BMX listing.',
      },
    ],
  },
  {
    version: '1.9.53',
    date: '2026-12-15',
    title: 'A fairer forecast check',
    improved: [
      {
        what: "For track staff: days the track was closed for work are now left out of the forecast's accuracy and its suggestions, since work says nothing about the weather.",
      },
    ],
  },
  {
    version: '1.9.52',
    date: '2026-12-15',
    title: 'Moto, lined up',
    fixed: [
      {
        what: 'For track staff: Moto beside Moto wants to know on Forecast now lines up neatly with the words around it.',
      },
    ],
  },
  {
    version: '1.9.51',
    date: '2026-12-15',
    title: 'Moto asks about the track',
    improved: [
      {
        what: 'For track staff: the box on Forecast where you say what the track is really like is now headed Moto wants to know, with a little Moto beside it.',
      },
    ],
  },
  {
    version: '1.9.50',
    date: '2026-12-15',
    title: 'Gentler panes',
    improved: [
      {
        what: "Panes that slide up from the bottom now rise a little slower, so it's easier to see where they came from and how to drag them back down.",
      },
    ],
  },
  {
    version: '1.9.49',
    date: '2026-12-15',
    title: 'An alerts bell for track staff',
    improved: [
      {
        what: 'For track staff: the admin page has its own bell at the top, where you pick weather alerts, feedback alerts or both. It takes the place of the alerts button on Today and the View site link.',
      },
    ],
  },
  {
    version: '1.9.48',
    date: '2026-12-15',
    title: 'Panes that slide',
    improved: [
      {
        what: "Panes that open from the bottom, like What's new, Feedback, Ask Moto and a race's details, now slide up, with a bar at the top you can drag down to close them.",
      },
      {
        what: "For track staff: Visitors, Site updates and Moto's questions now show today, the last 7 days and the last 30 days the same way, side by side in boxes with the numbers lined up.",
      },
    ],
  },
  {
    version: '1.9.47',
    date: '2026-12-15',
    title: "Smoother What's new",
    improved: [
      {
        what: "The What's new notes now have a handle at the top: drag it down to close them.",
      },
    ],
    fixed: [
      {
        what: "Opening What's new from the notice at the top of the page sometimes scrolled the page behind instead of the notes. The notes now scroll on their own.",
      },
    ],
  },
  {
    version: '1.9.46',
    date: '2026-12-15',
    title: 'Racing at any age, everywhere',
    improved: [
      {
        what: 'The question box now suggests asking Moto how to start racing at any age, to match.',
      },
    ],
  },
  {
    version: '1.9.45',
    date: '2026-12-15',
    title: 'Racing at any age',
    improved: [
      {
        what: 'Moto now offers to help anyone start racing, at any age, not just young kids.',
      },
    ],
  },
  {
    version: '1.9.44',
    date: '2026-12-15',
    title: 'Quicker clinic setup',
    improved: [
      {
        what: 'For track staff: adding a free clinic now takes one tap for its length, 1 hour or 2 hours. It starts on 1 hour and always ends when practice starts, even if practice moves.',
      },
      {
        what: 'For track staff: the admin calendar now looks like the one riders see, with each race day labelled and a green dot for a clinic.',
      },
    ],
  },
  {
    version: '1.9.43',
    date: '2026-12-15',
    title: 'A cleaner clinic listing',
    improved: [
      {
        what: "On the Race schedule, a clinic's time now reads like the other times, inside its green clinic box.",
      },
    ],
  },
  {
    version: '1.9.42',
    date: '2026-12-15',
    title: 'A shivering thermometer for cold days',
    improved: [
      {
        what: 'The weather picture at the top of the front page now shows a cold day as a shivering blue thermometer, and saves the snowflakes for real snow, with lots more of them falling.',
      },
    ],
  },
  {
    version: '1.9.41',
    date: '2026-12-14',
    title: 'Holidays at the track',
    improved: [
      {
        what: 'On holidays the top of the front page dresses up: Santa flies on Christmas Eve evening, with fireworks, hearts, shamrocks, Easter weekend, the flag, a Halloween moon, falling leaves and Christmas lights.',
        how: 'On Track status, look at the top of the page on the next holiday. Santa first flies on Christmas Eve, from 5 pm.',
      },
    ],
  },
  {
    version: '1.9.40',
    date: '2026-12-14',
    title: 'A night-time sky',
    improved: [
      {
        what: 'After sunset, the cloud in the weather picture at the top of the front page turns darker, so a cloudy night looks like night.',
      },
    ],
  },
  {
    version: '1.9.39',
    date: '2026-12-14',
    title: 'The weather, at a glance',
    improved: [
      {
        what: 'The top of the front page now shows the weather at the track right now as a picture in the corner: sun, clouds, rain, a storm, fog or the moon, with wind, heat or cold added, checked each time you open the page.',
        how: 'On Track status, tap the picture in the top corner to jump to the weather.',
      },
    ],
  },
  {
    version: '1.9.38',
    date: '2026-12-14',
    title: 'Two weeks at a glance',
    improved: [
      {
        what: 'For track staff: the bottom of Today has a chart of the last 14 days, showing releases or pull requests a day; slide the switch under it to choose.',
        how: "On the admin's Today, scroll to the bottom; tap a day to see its number.",
      },
    ],
  },
  {
    version: '1.9.37',
    date: '2026-12-14',
    title: 'Who to call, and easier closing',
    improved: [
      {
        what: 'Races on the front page now read a line at a time: the date, P/R and its times, when racing starts, then the points.',
      },
      {
        what: 'Moto now knows who to reach at other BMX tracks around the country, with the phone numbers each track lists on USA BMX.',
        how: 'Tap Moto and ask who to call at another track.',
      },
      {
        what: "Moto's window has a handle at the top: drag it down to close the window.",
        how: 'Open Moto, then pull the bar at the top down.',
      },
    ],
  },
  {
    version: '1.9.36',
    date: '2026-12-14',
    title: 'Race times, clearer',
    improved: [
      {
        what: 'The races on the front page now show practice and registration (P/R) on its own line above when racing starts, so you know to arrive for P/R, not for racing.',
        how: 'On the front page, look under Next race.',
      },
    ],
  },
  {
    version: '1.9.35',
    date: '2026-12-14',
    title: 'Sending races to USA BMX fixed',
    fixed: [
      {
        what: "For track staff: Send races to USA BMX now recognizes your USA BMX account as Oak Mountain's, so the races go through once its key is set.",
      },
    ],
  },
  {
    version: '1.9.34',
    date: '2026-12-14',
    title: 'Pages slide with your finger',
    improved: [
      {
        what: "On your phone, the page now slides with your finger as you swipe, showing the page you're going to, and Moto peeks out to wave when there are no more pages that way.",
        how: 'On your phone, swipe right on Track status to see Moto wave.',
      },
      {
        what: 'For track staff: the admin pages slide the same way when you swipe between them.',
      },
    ],
  },
  {
    version: '1.9.33',
    date: '2026-12-14',
    title: 'Races to USA BMX in one tap',
    improved: [
      {
        what: "For track staff: send the track's local races to USA BMX with one tap, so families find every Oak Mountain race on USA BMX's event list.",
        how: 'On the admin page, open Races and tap Send races to USA BMX.',
      },
    ],
  },
  {
    version: '1.9.32',
    date: '2026-12-14',
    title: 'Swipe between pages',
    improved: [
      {
        what: 'On your phone, swipe left or right to move between the pages at the bottom of the screen, without reaching for the buttons.',
        how: 'On your phone, swipe left on Track status to go to Race schedule.',
      },
      {
        what: 'For track staff: swipe left or right on the admin pages too, to move between Today, Races, Posts and the rest.',
      },
    ],
  },
  {
    version: '1.9.31',
    date: '2026-12-14',
    title: 'Sunny, windy days count in the track forecast',
    improved: [
      {
        what: 'The track forecast now knows sun and wind dry the track faster, so after a little rain on a sunny or windy day it is less likely to call the track closed when you can still ride.',
      },
    ],
  },
  {
    version: '1.9.30',
    date: '2026-12-14',
    title: 'The forecast now sees sun and wind',
    improved: [
      {
        what: "For track staff: the forecast now reads each day's sunshine and wind, so when you improve the forecast, you can make sunny, windy days count as drying the track faster.",
        how: 'On the admin page, open Forecast and tap Improve the forecast.',
      },
      {
        what: "For track staff: before you approve a forecast change, see every weather situation where its answer would change, and every check it edited, so nothing you didn't ask for changes.",
      },
    ],
  },
  {
    version: '1.9.29',
    date: '2026-12-14',
    title: 'Forecast changes at a glance',
    improved: [
      {
        what: 'For track staff: each forecast change in the list is named by what it changes, with when you sent it underneath, so you can tell them apart at a glance.',
        how: 'On the admin page, open Forecast and look under Changes.',
      },
    ],
  },
  {
    version: '1.9.28',
    date: '2026-12-14',
    title: 'A truer track forecast after light rain',
    improved: [
      {
        what: 'The track forecast no longer calls the track closed after a light shower it dries out from, so you can plan on riding more of the days you really can.',
      },
    ],
  },
  {
    version: '1.9.27',
    date: '2026-12-14',
    title: 'Your call on the forecast',
    improved: [
      {
        what: 'For track staff: improving the track forecast now shows a running list of exactly what will change, updated as you talk it through, and your call always goes through.',
        how: 'On the admin page, open Forecast, tap Suggest changes, then Deploy these changes when the list looks right.',
      },
      {
        what: 'For track staff: see how many people are on the site, and on the admin pages, right now.',
        how: 'On the admin page, open Today and look at Visitors.',
      },
    ],
  },
  {
    version: '1.9.26',
    date: '2026-12-14',
    title: 'Clinic days easier to spot',
    improved: [
      {
        what: 'For track staff: race days with a free clinic now have a thicker green ring on the admin calendar, so they stand out at a glance.',
        how: 'On the admin page, open Races and look for the green ring.',
      },
    ],
  },
  {
    version: '1.9.25',
    date: '2026-12-14',
    title: 'Forecast notes in one place',
    improved: [
      {
        what: "For track staff: the note on what the track's really like today now sits on the Forecast tab, beside the forecast it helps improve.",
        how: 'On the admin page, open Forecast: the note box is at the top.',
      },
    ],
  },
  {
    version: '1.9.24',
    date: '2026-12-14',
    title: 'Moto hops and waves',
    improved: [
      {
        what: 'Moto now waves with his arm out in front, beside his head, and every now and then hops up and down, cheers, tilts his head or wiggles, so he feels more alive.',
        how: 'Watch Moto in the bottom corner of any page.',
      },
      {
        what: 'For track staff: approve or abandon a track forecast change right on the admin page, after reading what it changes, so a better forecast reaches riders without opening GitHub.',
        how: 'On the admin page, open Forecast and look under Changes.',
      },
    ],
  },
  {
    version: '1.9.23',
    date: '2026-12-14',
    title: 'Follow a change live',
    improved: [
      {
        what: 'For track staff: watch a track forecast change you sent go from planning to live, step by step as it happens, so you know when it needs your approval and the moment it reaches riders.',
        how: 'On the admin page, open Forecast and look under Changes.',
      },
    ],
  },
  {
    version: '1.9.22',
    date: '2026-12-14',
    title: 'Rain that really fell',
    improved: [
      {
        what: 'For track staff: a change to the track forecast agreed with Claude on the admin page now gets made for you, ready to approve from your phone, so a better forecast reaches riders sooner.',
        how: 'On the admin page, open Forecast, tap Suggest changes, then Make this change.',
      },
    ],
    fixed: [
      {
        what: 'The track forecast now counts the rain actually measured at the weather stations nearest the track once it has fallen, instead of what was forecast, so a damp night no longer reads as a soaking.',
        how: 'On the front page, tap a day under Track forecast to see its rain.',
      },
    ],
  },
  {
    version: '1.9.21',
    date: '2026-12-14',
    title: 'A forecast that learns',
    improved: [
      {
        what: 'For track staff: tell the Track forecast what the track was really like, and get suggestions to make it more accurate, so riders get a better forecast over time.',
        how: 'On the admin page, use Tell the forecast about today on the Today tab, and Suggest changes under Improve the forecast on the Forecast tab.',
      },
    ],
  },
  {
    version: '1.9.20',
    date: '2026-12-14',
    title: 'Clearer alerts',
    improved: [
      {
        what: 'When something new comes to the site, the alert on your phone now says what it is, so you know without opening the site.',
      },
    ],
  },
  {
    version: '1.9.19',
    date: '2026-12-14',
    title: 'Tune-up',
    improved: [
      {
        what: 'A behind-the-scenes tune-up so new features and fixes can come faster. Everything looks and works the same.',
        how: 'Nothing to do: use the site as always.',
      },
    ],
  },
  {
    version: '1.9.18',
    date: '2026-12-14',
    title: 'Always up to date',
    improved: [
      {
        what: "The app now brings itself up to date when you're not using it, staying on the page you were on, so you no longer have to close and reopen it to get the latest.",
        how: 'Nothing to do: leave the app open, and it updates the next time you come back to it.',
      },
    ],
  },
  {
    version: '1.9.17',
    date: '2026-12-14',
    title: 'Version plate',
    improved: [
      {
        what: "The site's version now sits at the very bottom of every page on its own little number plate.",
        how: 'Scroll to the bottom of any page.',
      },
    ],
  },
  {
    version: '1.9.16',
    date: '2026-12-14',
    title: 'OMX Status',
    improved: [
      {
        what: 'Adding the site to your Home Screen now names it OMX Status. Already added it? Your shortcut keeps its old name until you add it again or rename it.',
        how: 'On your phone, open the site, tap Share, then Add to Home Screen.',
      },
    ],
  },
  {
    version: '1.9.15',
    date: '2026-12-13',
    title: 'Stop reading',
    improved: [
      {
        what: 'While Moto reads an answer aloud, its button turns into Stop reading, so you can stop it any time.',
        how: 'Tap Moto, ask a question, tap Read it to me, then tap Stop reading.',
      },
    ],
  },
  {
    version: '1.9.14',
    date: '2026-12-13',
    title: 'Said once',
    fixed: [
      {
        what: "Moto's answers about drive times now remind you once, in the highlighted box, that times and distances are rough, instead of saying it twice.",
        how: 'Tap Moto and ask: How far is Fountain City BMX?',
      },
    ],
  },
  {
    version: '1.9.13',
    date: '2026-12-13',
    title: "Other tracks' schedules",
    improved: [
      {
        what: "Moto's bubble now reminds you it can tell you another track's schedule: practice days, race days and times.",
        how: 'Tap Moto and ask: When does Fountain City BMX race?',
      },
    ],
  },
  {
    version: '1.9.12',
    date: '2026-12-13',
    title: 'Moving up a class',
    fixed: [
      {
        what: "Ask Moto how to move up a class and it now says what's true: a rider can choose to move up any time, and the wins only say when a rider has to.",
        how: 'Tap Moto and ask: How do you move up a class?',
      },
    ],
  },
  {
    version: '1.9.11',
    date: '2026-12-13',
    title: "The forecast doesn't forget rain",
    improved: [
      {
        what: "When a newer weather forecast drops rain an earlier one expected, the track forecast keeps it in mind for 12 hours, so rain that shows up anyway isn't missed.",
      },
    ],
  },
  {
    version: '1.9.10',
    date: '2026-12-13',
    title: 'Overnight rain counts in full',
    improved: [
      {
        what: 'The track forecast now adds the rain overnight to the rain the next day, so a wet night followed by a showery day counts as one rain, as it does on the track.',
        how: 'On the front page, tap a day under Track forecast to see its rain from 7 PM the night before to 7 PM.',
      },
    ],
  },
  {
    version: '1.9.9',
    date: '2026-12-13',
    title: 'Weather fits small phones',
    fixed: [
      {
        what: "On the smallest phones, the front page's weather for the next five days now fits on the screen instead of running off the edge.",
      },
    ],
  },
  {
    version: '1.9.8',
    date: '2026-12-13',
    title: 'Surer about dates',
    fixed: [
      {
        what: 'Moto now gives the day of the week for that 2023 honor straight away, without second-guessing itself.',
      },
    ],
  },
  {
    version: '1.9.7',
    date: '2026-12-13',
    title: 'A one-day honor',
    fixed: [
      {
        what: "Moto no longer suggests a rider's day from 2023 comes around every year: it was an honor for that one day.",
      },
    ],
  },
  {
    version: '1.9.6',
    date: '2026-12-13',
    title: "More of our local legend's story",
    improved: [
      {
        what: "Moto now knows that the family of the track's most famous rider once ran Oak Mountain, and the day his hometown named for him.",
      },
    ],
  },
  {
    version: '1.9.5',
    date: '2026-12-13',
    title: 'Moto knows our local legend',
    improved: [
      {
        what: "Ask Moto about the track's most famous rider and you get the whole story, from his first bike to his world titles, every fact checked against race results.",
      },
    ],
  },
  {
    version: '1.9.4',
    date: '2026-12-13',
    title: 'A calmer Feedback button',
    improved: [
      {
        what: "The Feedback button at the top of every page now matches the alerts bell beside it, so it's there when you want it without shouting.",
      },
    ],
  },
  {
    version: '1.9.3',
    date: '2026-12-13',
    title: 'Races look like races',
    fixed: [
      {
        what: "On the front page, the races coming up after the next one now say when racing starts and how many points they're worth, so they don't look like practices.",
      },
    ],
  },
  {
    version: '1.9.2',
    date: '2026-12-13',
    title: 'Feedback, easy to find',
    improved: [
      {
        what: 'Telling us what you think is now a button at the top of every page, right next to alerts.',
      },
    ],
  },
  {
    version: '1.9.1',
    date: '2026-12-13',
    title: 'Gold Cup points from Moto',
    fixed: [
      {
        what: 'Ask Moto what the Southeast Gold Cup Finals are worth and it now answers: a double point pre-race on Friday, then quadruple points Saturday and Sunday. It also knows every Gold Cup qualifier is triple points.',
        how: 'Tap Moto and ask: How many points are the Gold Cup Finals?',
      },
    ],
  },
  {
    version: '1.9.0',
    date: '2026-12-13',
    title: 'Points on the schedule',
    newThings: [
      {
        what: "See what every Oak Mountain race is worth: single, double or triple points, on the schedule, the front page, the track's posts and your calendar.",
        how: "Open Race schedule and look under each race's date, or tap a race on the month.",
      },
    ],
    improved: [
      {
        what: "Ask Moto about Oak Mountain's races and it now says how many points each one is worth.",
      },
      {
        what: "For track staff: set a race's points with one tap in the race form.",
      },
    ],
  },
  {
    version: '1.8.0',
    date: '2026-12-13',
    title: 'Tell us what you think',
    newThings: [
      {
        what: "Tell the track what you'd like added to the site, what's not working, or what you like. It goes straight to the track, and nothing about who sent it is kept.",
        how: 'Tap Feedback at the top of any page, write a few words, and send it.',
      },
    ],
    improved: [
      {
        what: 'Ask Moto about the Gold Cup Finals and it now knows Friday is a double point pre-race, before quadruple points Saturday and Sunday.',
      },
      {
        what: 'For track staff: each piece of feedback sends an alert that opens the new Feedback page in the admin center.',
      },
    ],
  },
  {
    version: '1.7.2',
    date: '2026-12-13',
    title: 'Moto knows the track better',
    improved: [
      {
        what: "Moto now knows more about Oak Mountain's history and the riders who got their start here.",
      },
    ],
  },
  {
    version: '1.7.1',
    date: '2026-12-13',
    title: 'Straighter race answers',
    fixed: [
      {
        what: 'Ask Moto about races at other tracks and it now lists only the races that fit your question, and for single point races more than 3 weeks out it points you to usabmx.com instead of guessing.',
        how: 'Tap Moto and ask: Where can I race a multi-point race this weekend?',
      },
    ],
  },
  {
    version: '1.7.0',
    date: '2026-12-13',
    title: 'Races at other tracks',
    newThings: [
      {
        what: "Moto now knows the races at other tracks across the Southeast, from USA BMX's event list, so you can find a race this weekend or a multi-point race worth the drive.",
        how: 'Tap Moto and ask: Where can I race a multi-point race this weekend?',
      },
    ],
    improved: [
      {
        what: "Gold Cup dates now come from USA BMX's event list as soon as a track posts them, so if a date moves, Moto gives the new one.",
        how: 'Tap Moto and ask: When and where is the next Southeast Gold Cup race?',
      },
    ],
  },
  {
    version: '1.6.17',
    date: '2026-12-13',
    title: 'The next Gold Cup race, right',
    fixed: [
      {
        what: 'Ask Moto for the next Southeast Gold Cup race and it now gives the soonest one, wherever it is, not just ours.',
        how: 'Tap Moto and ask: When and where is the next Southeast Gold Cup race?',
      },
    ],
  },
  {
    version: '1.6.16',
    date: '2026-12-13',
    title: 'Your first single point race is free',
    fixed: [
      {
        what: "The site now says exactly what's free for new riders: your first single point race, so nobody expects a free multi-point race.",
      },
    ],
  },
  {
    version: '1.6.15',
    date: '2026-12-13',
    title: "Moto's lines, tidied",
    improved: [
      {
        what: "Moto's reminders of what it can help with are trimmed to the most useful ones.",
      },
    ],
  },
  {
    version: '1.6.14',
    date: '2026-12-13',
    title: 'More from Moto',
    improved: [
      {
        what: "Moto has ten more things to tell you it can help with, from bike sizes and tires to how a race day works, so you'll see something new more often.",
      },
      {
        what: "Moto's example questions are all short now, so they're quick to read and tap.",
        how: 'Tap Moto, then tap any question under Try asking.',
      },
    ],
  },
  {
    version: '1.6.13',
    date: '2026-12-13',
    title: "Moto's track forecast",
    improved: [
      {
        what: "The 7-day track forecast is now Moto's: tap a day and Moto tells you what it predicts and why.",
        how: 'On the front page, tap any day under Track forecast.',
      },
    ],
  },
  {
    version: '1.6.12',
    date: '2026-12-13',
    title: 'Right-sized bike advice',
    fixed: [
      {
        what: 'Moto now sizes BMX bikes the way racers do, by top tube length from Micro Mini to Pro XXXL, not by wheel size, and knows the tires that suit each size.',
      },
    ],
  },
  {
    version: '1.6.11',
    date: '2026-12-13',
    title: 'Moto, every 10 seconds',
    improved: [
      {
        what: "Moto now shares something it can help with every 10 seconds, in a random order, so you'll see what it can do in your first half minute.",
      },
    ],
  },
  {
    version: '1.6.10',
    date: '2026-12-13',
    title: 'Moto speaks up even more',
    improved: [
      {
        what: "Moto now shares something it can help with every 15 seconds, in a random order, so you'll see what it can do within a minute.",
      },
    ],
  },
  {
    version: '1.6.9',
    date: '2026-12-13',
    title: 'Moto speaks up more often',
    improved: [
      {
        what: "Moto now shares what it can help with every 35 seconds, so you'll see more than its hello while you're on the page.",
      },
    ],
  },
  {
    version: '1.6.8',
    date: '2026-12-13',
    title: 'Try again, or call',
    improved: [
      {
        what: "When your phone can't reach the site, there's now a Try again button and a Call button for the track, so you know what to do before you head out.",
        how: 'On weak signal, tap Try again, or Call 205-586-2863.',
      },
    ],
  },
  {
    version: '1.6.7',
    date: '2026-12-13',
    title: 'The status, even on weak signal',
    fixed: [
      {
        what: "With weak signal at the park, the site now shows the last track status your phone saw that day, and when, instead of only saying it can't load.",
      },
    ],
  },
  {
    version: '1.6.6',
    date: '2026-12-13',
    title: 'Moto has more to say',
    improved: [
      {
        what: 'Now and then Moto tells you what it can help with, like planning your season, finding the next Gold Cup race, or clearing up a USA BMX rule.',
        how: 'Watch the bubble beside Moto in the bottom right corner, then tap Moto to ask.',
      },
      {
        what: "The alerts bell at the top now pulses until you turn alerts on, so it's easy to find.",
        how: 'Tap the bell at the top right.',
      },
    ],
  },
  {
    version: '1.6.5',
    date: '2026-12-13',
    title: 'Easier forecast settings for the track staff',
    improved: [
      {
        what: "For the track staff: each of the next 7 days is now one row of choices, Weather, Open, Wet or Work, and says plainly what the weather's guess is, so the forecast riders see is easy to set.",
      },
    ],
  },
  {
    version: '1.6.4',
    date: '2026-12-13',
    title: "Moto's new look",
    improved: [
      {
        what: 'Moto is now a friendly white robot in a BMX helmet, with glowing eyes and an M on its number plate, easy to spot in the corner of every page.',
        how: 'Tap Moto in the bottom right corner.',
      },
    ],
  },
  {
    version: '1.6.3',
    date: '2026-12-13',
    title: 'Moto comes to life',
    improved: [
      {
        what: 'Moto now floats in the bottom corner of every page, waving and looking around, so help with any BMX question is always a tap away.',
        how: 'Tap Moto in the bottom right corner.',
      },
    ],
  },
  {
    version: '1.6.2',
    date: '2026-12-13',
    title: "Today's weather by today's status",
    improved: [
      {
        what: "For the track staff: today's weather now shows right under the status buttons, with a note when the two disagree, so the status riders see is set in one place.",
      },
    ],
  },
  {
    version: '1.6.1',
    date: '2026-12-13',
    title: 'Clearer choices for the track staff',
    fixed: [
      {
        what: "For the track staff: the weather question now says it's about today's status, and what each choice does, so the status riders see is only changed on purpose.",
      },
    ],
  },
  {
    version: '1.6.0',
    date: '2026-12-13',
    title: 'The week ahead at the track, and why',
    newThings: [
      {
        what: 'Tap any day in the Track forecast to see why it says what it does: the chance of rain, how much, the high, or that the track set that day itself.',
        how: 'On the front page, tap a day under Track forecast. Tap it again, or the X, to close it.',
      },
    ],
    improved: [
      {
        what: 'The Track forecast now sits right under the track status, so the week ahead is the first thing you see.',
      },
    ],
    fixed: [
      {
        what: 'The Track forecast could miss rain the Weather Service expected. It now goes by the average of three weather forecasts, so rainy days, and the drying days after them, show up.',
      },
      {
        what: "The rain chances in the weather's next 5 days use the same average, so they match the Track forecast.",
      },
    ],
  },
  {
    version: '1.5.1',
    date: '2026-12-13',
    title: 'Checking the forecast',
    improved: [
      {
        what: 'For the track staff: a new Forecast tab shows how often the Track forecast was right about the rain over the last week, month and year, so the forecast you plan around keeps getting better.',
      },
    ],
  },
  {
    version: '1.5.0',
    date: '2026-12-13',
    title: 'See the week ahead at the track',
    newThings: [
      {
        what: "Plan your week: the front page shows whether the track is likely open on each of the next 7 days, from the rain and the track's own plans, like a work day.",
        how: "Look under the status on the front page for Track forecast: each day says Open, Maybe or Closed, and why. It's a forecast, so check the status on the day.",
      },
      {
        what: "Ask Moto about a day this week, and it knows the track's plans too, like a day closed for track work.",
        how: 'Ask Moto "Will the track be open Friday?"',
      },
    ],
    improved: [
      {
        what: '"Something new on the site" alerts come at most once a day, and never at night, so your phone stays quiet.',
      },
      {
        what: "For the track staff: the admin's Track forecast card can set any of the next 7 days to likely open, likely closed for a wet track, or closed for track work, so families can plan around a work day.",
      },
    ],
  },
  {
    version: '1.4.3',
    date: '2026-12-13',
    title: 'Fewer, better alerts',
    improved: [
      {
        what: '"Something new on the site" alerts now come only when a release adds something new you can use, not for small fixes, so each one is worth a look.',
      },
    ],
  },
  {
    version: '1.4.2',
    date: '2026-12-13',
    title: "A tidier what's new",
    fixed: [
      {
        what: 'The "Something\'s new" note at the top of the page is easier to read and sits neatly under the header, so it no longer gets in the way of the track status.',
      },
    ],
  },
  {
    version: '1.4.1',
    date: '2026-12-13',
    title: "Never miss what's new",
    improved: [
      {
        what: "Already had alerts on? You'll now also hear when something new comes to the site, so you don't miss a change that helps you.",
        how: 'Rather not? Tap the bell, untick "Something new on the site" and tap Save changes.',
      },
    ],
  },
  {
    version: '1.4.0',
    date: '2026-12-13',
    title: "Hear when something's new",
    newThings: [
      {
        what: 'Get an alert on your phone whenever the site gets something new, so you never miss a change that helps you.',
        how: 'Tap the bell at the top right and make sure "Something new on the site" is ticked, then tap Turn on alerts. Alerts already on? Tick it and tap Save changes.',
      },
    ],
    improved: [
      {
        what: 'These notes now cover all that each release brought you, with a "Try it" line under each new thing showing how to use it.',
      },
    ],
  },
  {
    version: '1.3.0',
    date: '2026-12-13',
    title: "See what's new on the site",
    newThings: [
      {
        what: "When the site changes, a small sparkle at the top of the page tells you, and these notes say what's new and what it means for you, with every earlier change below.",
        how: 'Tap "See what\'s new" next to the sparkle, or "What\'s new" at the very bottom of any page.',
      },
    ],
  },
  {
    version: '1.2.1',
    date: '2026-12-13',
    title: 'A smarter Moto, and clearer drive times',
    newThings: [
      {
        what: 'Moto keeps getting better: the track staff read the questions riders ask, to fix answers that miss. Questions are kept 30 days, without who asked.',
        how: 'Just ask Moto as usual, and leave your name and address out of questions.',
      },
    ],
    improved: [
      {
        what: "Planning a trip? Any answer with a drive time or distance now says plainly it's a rough estimate, so you know to check a map app before you go.",
      },
    ],
    fixed: [
      {
        what: 'The track staff can reach every part of their page from one menu on a phone, so quick updates from the track are easier.',
      },
    ],
  },
  {
    version: '1.2.0',
    date: '2026-12-13',
    title: 'Know if the track will be open, and plan your race season',
    newThings: [
      {
        what: "Wondering if it's too wet to ride? Moto works out the chance the track is open today, tomorrow or days ahead, from recent and coming rain.",
        how: 'Ask Moto "Will the track be open tomorrow?" or "Do you think it\'ll be open next weekend?" It\'s a forecast, not a promise.',
      },
      {
        what: 'Plan your season: Moto knows every 2027 USA BMX national, with a rough drive time to each and which are indoors.',
        how: 'Ask Moto "Which nationals are within 5 hours\' drive?" or "Which nationals are indoors?"',
      },
      {
        what: "Chasing a Gold Cup spot? Moto knows the 2027 Gold Cup qualifiers and finals, region by region, Oak Mountain's own included.",
        how: 'Ask Moto "When are the Gold Cup qualifiers near us?"',
      },
      {
        what: 'Drive times from your own town, not just from the track.',
        how: 'Say where you\'re starting, like "Which nationals are within 6 hours of Huntsville?" Moto gives rough times from there.',
      },
      {
        what: "Not sure what to ask? A slowly scrolling strip in Moto's pane shows everything Moto can help with.",
        how: 'Open Moto and watch the "Ask Moto about" strip, then ask about any of them.',
      },
    ],
    improved: [
      {
        what: 'When rain may have made the track too wet, or dried it out, the track staff now get a heads-up to check, to help keep the status here up to date.',
      },
      {
        what: "Moto's latest answer is at the top, under the question you asked, so you don't have to scroll to find it.",
      },
      {
        what: 'Lists of races, nationals or tracks come as bullet points, easy to scan.',
      },
      {
        what: 'On an iPhone, the alerts bell shows the steps to add the site to your Home Screen first, the one way iPhones allow alerts.',
      },
    ],
  },
  {
    version: '1.1.0',
    date: '2026-12-13',
    title: 'Meet Moto, your BMX expert',
    newThings: [
      {
        what: "Got a BMX question, at the track or at home? Moto, the site's AI BMX expert, answers in seconds about this track, racing, gear and more.",
        how: 'Tap Moto, the smiling yellow plate at the top of any page, and type a question like "What do I need for my first race?"',
      },
      {
        what: 'Ask out loud when typing is a pain, like with gloves on at the track.',
        how: 'Open Moto, tap the microphone in the question box and say your question. Moto asks it when you stop talking.',
      },
      {
        what: 'Hands full? Moto can read its answer aloud.',
        how: "Tap Read it to me under Moto's answer.",
      },
      {
        what: 'Talk it through: a back-and-forth conversation with Moto, out loud. What you say becomes text and the recording is never kept.',
        how: 'Open Moto and tap Talk to Moto, then just talk. Moto answers out loud and listens again. Tap the X to end the conversation.',
      },
      {
        what: 'Moto follows the conversation, so you can ask a follow-up without starting over.',
        how: 'After an answer, ask "What about for a 6 year old?" or "And how much does that cost?"',
      },
      {
        what: 'Moto knows the USA BMX rulebook, so you can check a rule before race day, like moving up from novice or racing a cruiser.',
        how: 'Ask Moto "When does my kid move up from novice?"',
      },
      {
        what: "Moto knows the track's own schedule and weather, so you can ask about practice, races, clinics and rain in plain words.",
        how: 'Ask Moto "When\'s the next free clinic?" or "Will it rain at practice this week?"',
      },
      {
        what: 'Traveling? Moto knows other BMX tracks around the country, near and far.',
        how: 'Ask Moto "What BMX tracks are in Georgia?" or "Where\'s the nearest other BMX track?"',
      },
      {
        what: 'Example questions to get you started, for new families and for racers.',
        how: 'Open Moto and tap any example question to ask it.',
      },
    ],
  },
  {
    version: '1.0.0',
    date: '2026-12-12',
    title: 'Know before you go',
    newThings: [
      {
        what: "Know before you load the car: whether the track is open, closed because it's wet, or closed for track work, the moment the track staff set it.",
        how: 'Open bmxtrackstatus.com. The status is the first thing on the page.',
      },
      {
        what: 'See how fresh the status is: it says when it was last updated, and a page left open checks for news every 30 seconds on its own.',
        how: 'Look above the status for "Updated" and the time.',
      },
      {
        what: 'Race day shows itself: on a race date the front page says Race day! with the practice and registration times. Racing starts right after.',
        how: 'Open the site on a race day.',
      },
      {
        what: "Practice nights announced on the day: Practice tonight! with the times, or No practice tonight, so you don't drive out for nothing.",
        how: 'Check the front page on a Tuesday afternoon. The Practice section always says when practice usually is.',
      },
      {
        what: 'New to BMX? Free clinics with Coach Donna before some races, no sign-up. Your first race is free, with free loaner bikes and helmets at practice, races and clinics.',
        how: 'When a free clinic is coming up, look for the New to BMX? card on the front page, and races marked "Free clinic, all riders welcome" on Race schedule.',
      },
      {
        what: "What to wear, said plainly, so new riders aren't turned away: long sleeves, long pants and closed-toed shoes.",
        how: "It's in the Practice section on the front page and on Race schedule.",
      },
      {
        what: 'The next race right on the front page, with its times and fee, and the two after it.',
        how: 'Scroll down the front page to Next race, or tap See the full schedule.',
      },
      {
        what: "Every race ahead, with its practice and registration times, any clinic, the race's name and the entry fee.",
        how: 'Tap Race schedule. Switch between List and Calendar, and tap a race day in the calendar for its times.',
      },
      {
        what: "Races in your own calendar, kept up to date: when a race moves or is cancelled, your phone's calendar changes too.",
        how: 'On Race schedule, under "Add races to your calendar", tap iPhone or Mac, or Google Calendar.',
      },
      {
        what: "Add one race to your calendar, or get directions to the track, from that race's details.",
        how: 'On Race schedule, switch to Calendar and tap a race day, then Add to my calendar or Directions to the track.',
      },
      {
        what: 'Postponed or cancelled races are marked plainly, with the new date when there is one, so you never show up on the wrong day.',
        how: "On Race schedule, a race that's off says Cancelled or Postponed in place of its times.",
      },
      {
        what: 'Phone alerts, so you hear first: when the track closes or opens, practice is on or off, a race is postponed or cancelled, and the morning of race day.',
        how: 'Tap the bell at the top right, pick what you want, then tap Turn on alerts. To change them later, tick or untick and tap Save changes, or tap Turn off alerts.',
      },
      {
        what: "The weather at the track: now, rain in the last 24 hours, and a 5-day forecast, so you know what to bring and whether it's been wet.",
        how: 'Scroll down the front page to the weather.',
      },
      {
        what: 'Find the track first time: a map, directions, and how to find the BMX track inside Oak Mountain State Park.',
        how: 'Tap Finding the track, then Get directions for your map app.',
      },
      {
        what: 'How often the track closes, and for how long, in the closure log.',
        how: 'Tap Closure log.',
      },
      {
        what: 'Keep the site one tap away, like an app.',
        how: 'On an iPhone, tap Share, then Add to Home Screen. On Android, open the browser menu and tap Add to Home screen. It opens straight to the status.',
      },
      {
        what: "A question the site can't answer? The track operator's name and phone number are on the front page.",
        how: 'Scroll to the bottom of the front page.',
      },
      {
        what: 'Faster news on Facebook: the track staff get ready-written posts for the status and the next race, so updates go out sooner.',
        how: 'Search Facebook for Oak Mountain BMX Track and follow the page.',
      },
    ],
  },
]

/** Whether version `a` comes after version `b`, number by number. */
export function isNewerVersion(a: string, b: string): boolean {
  const [x, y] = [a, b].map((v) => v.split('.').map(Number))
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i]
  return false
}

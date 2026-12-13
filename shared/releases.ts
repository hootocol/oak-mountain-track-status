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
  newThings?: readonly string[]
  improved?: readonly string[]
  fixed?: readonly string[]
}

export const RELEASES: readonly Release[] = [
  {
    version: '1.3.0',
    date: '2026-12-13',
    title: "See what's new on the site",
    newThings: [
      "When something on the site gets better, you'll know: a small sparkle at the top of the page points you to what changed and what it means for you, with earlier changes below.",
    ],
  },
  {
    version: '1.2.1',
    date: '2026-12-13',
    title: 'A smarter Moto, and clearer drive times',
    newThings: [
      'Moto keeps getting smarter: the track reads the questions riders ask, to fix answers that miss. Questions are kept for 30 days, without who asked, so leave your name and address out.',
    ],
    improved: [
      "Planning a trip? Any answer from Moto with a drive time or distance now says plainly it's a rough estimate, so you know to check a map before you head out.",
    ],
    fixed: [
      'The track staff can reach every part of their page from one menu on a phone, so quick updates from the track are easier.',
    ],
  },
  {
    version: '1.2.0',
    date: '2026-12-13',
    title: 'Know if the track will be open, and plan your race season',
    newThings: [
      "Wondering if it's too wet to ride? Ask Moto if the track is likely to be open today, tomorrow or next weekend. It's worked out from recent rain, so it's a forecast, not a promise.",
      'When rain may have made the track too wet, or dried it out, the track staff now get a heads-up to check, to help keep the status here up to date.',
      'Plan your season: Moto knows the 2027 nationals, a rough drive time for each and which are indoors, so you can pick the ones that suit your family.',
      "Chasing a Gold Cup spot? Moto knows every 2027 Gold Cup qualifier and final, region by region, including Oak Mountain's own.",
      'Not sure what to ask? A slowly scrolling list shows everything Moto can help with.',
    ],
    improved: [
      "Moto's latest answer is right at the top, under the question you asked, so you don't have to scroll.",
      'Lists of races or tracks are easy to scan, as bullet points.',
      'Drive times from your town: say where you\'re starting from, like "from Huntsville", and Moto gives rough times from there.',
      'On an iPhone, the alerts bell shows the steps to add the site to your Home Screen first, the one way iPhones allow alerts.',
    ],
  },
  {
    version: '1.1.0',
    date: '2026-12-13',
    title: 'Meet Moto, your BMX expert',
    newThings: [
      'Got a question at the track or at home? Tap Moto at the top of any page and ask, typed or out loud, about this track or BMX racing, and get an answer in seconds.',
      'Hands full? "Read it to me" reads Moto\'s answer aloud.',
      'Talk to Moto: a back-and-forth conversation, out loud. What you say is turned into text and the recording thrown away.',
      'Example questions to get you started, and Moto follows the conversation, so you can ask a follow-up.',
    ],
  },
  {
    version: '1.0.0',
    date: '2026-12-12',
    title: 'Know before you go',
    newThings: [
      'Check before you load the car: whether the track is open, closed for wet or closed for track work, at a glance.',
      'Never miss a ride: practice nights and free clinics are announced here on the day.',
      'The race schedule, with clinics, race names and entry fees, and a calendar you can add to your phone.',
      'See how often the track closes, and for how long, in the closure log.',
      'Find the track first time: a map and directions from I-65 straight to the BMX track in the park.',
      'The weather at the track, so you know what to bring.',
      'Hear it first: turn on phone alerts from the bell for the track opening or closing, practice and races.',
    ],
  },
]

/** Whether version `a` comes after version `b`, number by number. */
export function isNewerVersion(a: string, b: string): boolean {
  const [x, y] = [a, b].map((v) => v.split('.').map(Number))
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i]
  return false
}

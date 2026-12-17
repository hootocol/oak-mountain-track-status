import { GOLD_CUP_2027, SOUTHEAST_MILES, goldCupLines } from './goldCup'
import { CONTACTS_READ, TRACK_CONTACTS } from './trackContacts'
import { US_TRACKS } from './usTracks'

export { GOLD_CUP_2027, SOUTHEAST_MILES, goldCupLines }

/**
 * Other tracks and the national series, for Moto (D31). Looked up on
 * December 13, 2026 from USA BMX's track finder, each track's USA BMX page and
 * calendar, and USA BMX's 2027 schedule announcement (Aug 30, 2026). Schedules
 * change: answers send riders to the track's page to check.
 */
export const LOOKED_UP = 'December 13, 2026'

export interface National {
  name: string
  /** First and last day, `YYYY-MM-DD`. */
  from: string
  to: string
  track: string
  where: string
  /** Rough hours' drive from Oak Mountain, by the usual interstate routes. */
  driveHours: number
  /**
   * Where it is, for drives from any town (user, 2026-12-16): its track's
   * spot on USA BMX's list, or an arena's town.
   */
  latitude: number
  longitude: number
  /**
   * Indoors: USA BMX says so (Blue Ridge, Show Me State), or it's in an arena
   * or expo hall by its venue.
   */
  indoor?: boolean
}

/** The 2027 USA BMX national series, in date order. */
export const NATIONALS_2027: readonly National[] = [
  {
    name: 'Winter Nationals',
    from: '2027-01-08',
    to: '2027-01-10',
    track: 'Black Mountain BMX',
    where: 'Phoenix, AZ',
    latitude: 33.7053,
    longitude: -112.0568,
    driveHours: 24,
  },
  {
    name: 'Sunshine State Nationals',
    from: '2027-01-15',
    to: '2027-01-17',
    track: 'Okeeheelee BMX',
    where: 'West Palm Beach, FL',
    latitude: 26.6515,
    longitude: -80.172,
    driveHours: 10.5,
  },
  {
    name: 'Blue Ridge Nationals',
    from: '2027-01-29',
    to: '2027-01-31',
    track: 'Virginia Horse Center',
    where: 'Lexington, VA',
    latitude: 37.81,
    longitude: -79.41,
    driveHours: 8.5,
    indoor: true,
  },
  {
    name: 'Show Me State Nationals',
    from: '2027-02-12',
    to: '2027-02-14',
    track: 'Wilson Logistics Arena',
    where: 'Springfield, MO',
    latitude: 37.2,
    longitude: -93.29,
    driveHours: 8.5,
    indoor: true,
  },
  {
    name: 'So-Cal Nationals',
    from: '2027-02-26',
    to: '2027-02-28',
    track: 'Industry Hills Expo Center',
    where: 'City of Industry, CA',
    latitude: 34.02,
    longitude: -117.94,
    driveHours: 28,
    indoor: true,
  },
  {
    name: 'Cajun Nationals',
    from: '2027-03-12',
    to: '2027-03-14',
    track: 'Ike Hamilton Expo Center',
    where: 'West Monroe, LA',
    latitude: 32.55,
    longitude: -92.19,
    driveHours: 6,
    indoor: true,
  },
  {
    name: 'Golden State Nationals',
    from: '2027-03-19',
    to: '2027-03-21',
    track: 'Grand Prix BMX',
    where: 'Perris, CA',
    latitude: 33.8529,
    longitude: -117.2014,
    driveHours: 28,
  },
  {
    name: 'Carolina Nationals',
    from: '2027-04-02',
    to: '2027-04-04',
    track: 'Rock Hill BMX Supercross Track',
    where: 'Rock Hill, SC',
    latitude: 34.9744,
    longitude: -80.9667,
    driveHours: 6,
  },
  {
    name: 'Great Northwest Nationals',
    from: '2027-04-09',
    to: '2027-04-11',
    track: 'First Interstate Bank Center',
    where: 'Redmond, OR',
    latitude: 44.25,
    longitude: -121.16,
    driveHours: 38,
    indoor: true,
  },
  {
    name: 'Lone Star Nationals',
    from: '2027-04-16',
    to: '2027-04-18',
    track: 'H-Town BMX',
    where: 'Houston, TX',
    latitude: 29.9574,
    longitude: -95.4207,
    driveHours: 9.5,
  },
  {
    name: 'Legacy Nationals',
    from: '2027-04-23',
    to: '2027-04-25',
    track: 'Hardesty National BMX Stadium',
    where: 'Tulsa, OK',
    latitude: 36.1643,
    longitude: -95.9812,
    driveHours: 9.5,
  },
  {
    name: 'Dixieland Nationals',
    from: '2027-04-30',
    to: '2027-05-02',
    track: 'Cobb County BMX',
    where: 'Powder Springs, GA',
    latitude: 33.8777,
    longitude: -84.6673,
    driveHours: 2.5,
  },
  {
    name: "Land O' Lakes Nationals",
    from: '2027-05-14',
    to: '2027-05-16',
    track: 'Pineview Park BMX',
    where: 'Saint Cloud, MN',
    latitude: 45.557,
    longitude: -94.2434,
    driveHours: 16,
  },
  {
    name: 'Music City Nationals',
    from: '2027-05-28',
    to: '2027-05-30',
    track: 'Music City BMX',
    where: 'Nashville, TN',
    latitude: 36.1063,
    longitude: -86.6262,
    driveHours: 3.25,
  },
  {
    name: 'Spring Nationals',
    from: '2027-06-04',
    to: '2027-06-06',
    track: 'Duke City BMX',
    where: 'Albuquerque, NM',
    latitude: 35.07,
    longitude: -106.6248,
    driveHours: 18.5,
  },
  {
    name: 'Midwest Nationals',
    from: '2027-06-18',
    to: '2027-06-20',
    track: 'Rockford BMX',
    where: 'Rockford, IL',
    latitude: 42.3032,
    longitude: -89.1346,
    driveHours: 11,
  },
  {
    name: 'Vegas Nationals',
    from: '2027-06-25',
    to: '2027-06-27',
    track: 'Orleans Hotel & Casino',
    where: 'Las Vegas, NV',
    latitude: 36.1,
    longitude: -115.2,
    driveHours: 26,
    indoor: true,
  },
  {
    name: 'Stars N Stripes Nationals',
    from: '2027-07-02',
    to: '2027-07-04',
    track: 'South Park BMX',
    where: 'South Park, PA',
    latitude: 40.3323,
    longitude: -80.0074,
    driveHours: 11.5,
  },
  {
    name: 'Mount Rushmore Nationals',
    from: '2027-07-09',
    to: '2027-07-11',
    track: 'Rapid City BMX',
    where: 'Rapid City, SD',
    latitude: 44.0576,
    longitude: -103.2041,
    driveHours: 21,
  },
  {
    name: 'Jet City Nationals',
    from: '2027-07-16',
    to: '2027-07-18',
    track: 'SeaTac BMX',
    where: 'SeaTac, WA',
    latitude: 47.4807,
    longitude: -122.3091,
    driveHours: 39,
  },
  {
    name: 'Empire Nationals',
    from: '2027-07-30',
    to: '2027-08-01',
    track: 'Tri-City BMX',
    where: 'Schenectady, NY',
    latitude: 42.8044,
    longitude: -73.9925,
    driveHours: 16,
  },
  {
    name: 'Great Salt Lake Nationals',
    from: '2027-08-06',
    to: '2027-08-08',
    track: 'Rad Canyon BMX',
    where: 'South Jordan, UT',
    latitude: 40.5725,
    longitude: -112.0138,
    driveHours: 27,
  },
  {
    name: 'Cornhusker Nationals',
    from: '2027-08-13',
    to: '2027-08-15',
    track: 'Star City BMX',
    where: 'Lincoln, NE',
    latitude: 40.8279,
    longitude: -96.7195,
    driveHours: 14,
  },
  {
    name: 'Hoosier Nationals',
    from: '2027-09-03',
    to: '2027-09-05',
    track: 'Burdette Park BMX',
    where: 'Evansville, IN',
    latitude: 37.944,
    longitude: -87.6489,
    driveHours: 5.5,
  },
  {
    name: 'Gator Nationals',
    from: '2027-10-08',
    to: '2027-10-10',
    track: 'Sarasota BMX',
    where: 'Sarasota, FL',
    latitude: 27.3506,
    longitude: -82.5125,
    driveHours: 9,
  },
  {
    name: 'Derby City Nationals',
    from: '2027-10-15',
    to: '2027-10-17',
    track: 'Derby City BMX',
    where: 'Louisville, KY',
    latitude: 38.2838,
    longitude: -85.5529,
    driveHours: 6,
  },
  {
    name: 'Battlefield Nationals',
    from: '2027-10-22',
    to: '2027-10-24',
    track: 'NOVA BMX',
    where: 'Woodbridge, VA',
    latitude: 38.6852,
    longitude: -77.3513,
    driveHours: 11,
  },
  {
    name: 'Fall Nationals',
    from: '2027-10-29',
    to: '2027-10-31',
    track: 'Metro BMX',
    where: 'Bakersfield, CA',
    latitude: 35.3935,
    longitude: -119.0235,
    driveHours: 28,
  },
  {
    name: 'Race of Champions',
    from: '2027-11-25',
    to: '2027-11-26',
    track: 'SageNet Center',
    where: 'Tulsa, OK',
    latitude: 36.13,
    longitude: -95.93,
    driveHours: 9.5,
    indoor: true,
  },
  {
    name: 'Grand Nationals',
    from: '2027-11-27',
    to: '2027-11-28',
    track: 'SageNet Center',
    where: 'Tulsa, OK',
    latitude: 36.13,
    longitude: -95.93,
    driveHours: 9.5,
    indoor: true,
  },
]

const DAY = new Intl.DateTimeFormat('en-US', {
  weekday: 'short',
  month: 'short',
  day: 'numeric',
  timeZone: 'UTC',
})
const day = (iso: string) => DAY.format(new Date(`${iso}T12:00:00Z`))

export function nationalLine({
  name,
  from,
  to,
  track,
  where,
  driveHours,
  indoor,
}: National): string {
  return `${name}: ${day(from)} to ${day(to)}, ${to.slice(0, 4)}, ${track}, ${where}, about ${driveHours} hours' drive${indoor ? ', indoor' : ''}`
}

/** Every US track, one line a state. */
function directory(): string {
  const byState = new Map<string, string[]>()
  for (const [state, city, name] of US_TRACKS)
    byState.set(state, [
      ...(byState.get(state) ?? []),
      `${name} (${city}, ${state})`,
    ])
  return [...byState.values()].map((tracks) => tracks.join('; ')).join('\n')
}

export const BMX_GUIDE = `Looked up on ${LOOKED_UP}. Schedules change, so when you give another track's days or times, say they're from its USA BMX page and to check there (usabmx.com, Tracks) or on its Facebook page before driving.

Other tracks near Oak Mountain:
- Alabama has three USA BMX tracks: Oak Mountain BMX (Pelham), Fountain City BMX (Prattville) and Circle City BMX (Dothan). Weaver BMX, in older lists, is no longer listed by USA BMX.
- Fountain City BMX, Prattville, AL, at the David D. Whetstone Jr. Sports Complex just north of Montgomery: the nearest other track, about 70 miles and an hour and 10 minutes away. Practice Tuesday and Friday nights 6 to 8 PM, $5. Races on Sundays: registration and practice 2 to 4 PM, racing right after, $10. No 2027 schedule posted yet.
- Circle City BMX, Dothan, AL, Westgate Park: about 190 miles, 3 hours. Open all year. Practice Tuesdays (6:30 to 8 PM from January 2027). Races Sundays at 2 PM, registration 2 to 3 PM; the schedule is posted through June 2027. A long, fast downhill track with paved turns, covered when not in use.
- Mag Ridge BMX Park, Ridgeland, MS, near Jackson: Mississippi's only USA BMX track, about 255 miles, 4 hours, Central time. Practice Tuesdays and Thursdays, races Saturdays; it has lights for night racing.
- Tennessee has four: Bradley BMX (Cleveland, about 30 miles from Chattanooga, which has no track; Eastern time; practice Tuesday and Thursday evenings, races Friday nights and Saturdays), Music City BMX (Nashville, about 3 hours 15 minutes; practice Tuesday and Thursday 6 to 8 PM, Sunday races with registration 2 to 3 PM), Shelby Farms BMX (Memphis; 2027 calendar posted, Tuesday and Saturday races and Thursday practice from March 2 to December 11, with a Gold Cup qualifier July 24 and a state qualifier July 25, 2027) and Smoky Mountain BMX (Morristown, Eastern time; only a few events a year).
- Georgia has five, all on Eastern time, an hour ahead of Pelham: Cobb County BMX (Powder Springs, about 2.5 hours; Sunday races, registration noon to 1:30 PM), Peachtree BMX (Peachtree City; Saturday races), Noonday BMX (Marietta; Wednesday practice, Sunday races, run with Cobb County), Sandy Ridge BMX (McDonough; Saturday races) and Blanchard Woods BMX (Evans, near Augusta; practice Tuesday and Thursday 6 to 8:30 PM, races every Saturday, registration 6 to 7 PM, racing 7:30).
- Florida has 16, none in the Panhandle, all on Eastern time, an hour ahead of Pelham; the nearest are High Springs BMX (near Gainesville, about 6.5 to 7.5 hours; practice and local races Tuesday and Thursday nights, registration 6:15 to 7 PM), Jacksonville BMX (races Tuesday and Friday, registration 6:30 to 7:30 PM, racing at 8) and Ancient City BMX (St. Augustine). The Florida state series for 2026-27 has 2027 stops at Tampa (Jan 8 to 10, 2027), Okeeheelee (Feb 5 to 7, 2027), Charlotte in Punta Gorda (Mar 19 to 21, 2027), High Springs (Apr 23 to 25, 2027) and the final at ORL BMX in Orlando (May 14 to 16, 2027).
- Drive times are rough. Alabama and Mississippi state series dates for 2027 aren't posted yet.

The 2027 USA BMX national series (from USA BMX's schedule; most run Friday to Sunday). None is in Alabama; the nearest are the Dixieland Nationals at Cobb County BMX in Powder Springs, GA (about 2.5 hours) and the Music City Nationals in Nashville (about 3 hours 15 minutes). 2027 is USA BMX's 50th year. The 2026 national season ended with the Grand Nationals at Thanksgiving, so a rider asking about this year's or the next national means these 2027 dates.
${NATIONALS_2027.map(nationalLine).join('\n')}
The Derby City Nationals move from their usual Labor Day weekend to October in 2027. The drive times are rough, from Oak Mountain by the usual interstate routes: say so, and add stops for a long drive. The miles to the Gold Cup qualifiers are from Oak Mountain too. When a rider names the town they'd start from, use find_races_near for the tracks and nationals within their drive, and its times from there; otherwise say these are from Oak Mountain, and that they can name their own town for times from there. Indoor means USA BMX calls it indoor (Blue Ridge, Show Me State) or it's in an arena or expo hall; the rest are outdoor tracks. To plan a season of nationals, pick from these by drive time, dates and indoor or not, and say which fall on the same weekend.

The 2027 USA BMX Gold Cup series (from USA BMX's Gold Cup schedule, Oct 9, 2026): through the season riders race Gold Cup qualifiers in their region, then the region's Gold Cup Finals in September. Any USA BMX member can race the Gold Cup Finals, with no qualifying, in any region and in more than one. Racing two qualifiers in the region and both Saturday and Sunday of its Finals is what makes a rider eligible for the series standings and a Gold Cup plate there (the rulebook's "Eligibility Requirements", XIX.A, are for those awards, not for racing). The only race a rider must qualify for is the Race of Champions, the invitation-only pre-race at the Grand Nationals (rulebook XX). Oak Mountain BMX is in the Southeast region, and USA BMX's Gold Cup schedule lists its qualifier on Saturday, May 22, 2027; for what that day's race is called here, its times and fee, the track's own schedule above comes first. Only the tracks listed here are 2027 Gold Cup qualifiers: never call another track one. Rough driving miles from Oak Mountain to the other Southeast qualifiers and the finals at High Springs, closest first (Noonday is in Marietta, GA, Bradley in Cleveland, TN, Mag Ridge in Ridgeland, MS, Shelby Farms in Memphis); say they're rough: ${Object.entries(
  SOUTHEAST_MILES,
)
  .map(([track, miles]) => `${track}, about ${miles} miles`)
  .join(
    '; ',
  )}. Qualifier dates can change: say to check the track's USA BMX page.
${GOLD_CUP_2027.flatMap(goldCupLines).join('\n')}

Every USA BMX track in the US, by state (name, then city). It doesn't say which are racing now: seasonal tracks close for the winter.
${directory()}

Who to reach at each other track (for Oak Mountain, use the track guide), as USA BMX lists them under "Reach out to us" on the track's contact page, read ${CONTACTS_READ}: names and phone numbers as each track wrote them, with roles only where the track gave them; TO means track operator. When asked who runs or leads a track, who its track operator is, or how to reach it, give its listing and say it's from the track's USA BMX contact page, which can change. Don't say who the track operator is unless the listing says so: otherwise say these are the people the track lists to reach. No emails here: point to the track's USA BMX contact page for those.
${TRACK_CONTACTS.map(([state, name, contacts]) => `${name} (${state}): ${contacts}`).join('\n')}`

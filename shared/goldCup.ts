/**
 * USA BMX's 2027 Gold Cup series, for Moto (D31): each region's qualifiers,
 * then its finals. From USA BMX's "2027 Gold Cup Series Schedule" (Oct 9,
 * 2026), looked up December 13, 2026. A few names are as the other tracks'
 * guide gives them (Mag Ridge, Noonday, Bradley), not the page's spelling.
 */

/** State or province, `YYYY-MM-DD` (null while not set), track. */
export type Qualifier = readonly [string, string | null, string]

export interface GoldCupRegion {
  region: string
  qualifiers: readonly Qualifier[]
  finals: { from: string; to: string; track: string; where: string }
}

export const GOLD_CUP_2027: readonly GoldCupRegion[] = [
  {
    region: 'Southeast',
    qualifiers: [
      ['FL', '2027-02-20', 'Ancient City BMX'],
      ['FL', '2027-03-06', 'Triple Creek BMX'],
      ['SC', '2027-03-06', 'Rock Hill BMX Supercross Track'],
      ['MS', '2027-05-14', 'Mag Ridge BMX Park'],
      ['AL', '2027-05-22', 'Oak Mountain BMX'],
      ['NC', '2027-05-22', 'Capital City BMX'],
      ['SC', '2027-06-12', 'Lexington BMX'],
      ['GA', '2027-06-19', 'Noonday BMX'],
      ['TN', '2027-07-17', 'Bradley BMX'],
      ['TN', '2027-07-24', 'Shelby Farms BMX'],
      ['FL', '2027-08-14', 'Okeeheelee BMX'],
    ],
    // The Gold Cup page gives only the 24th; the national schedule, Fri to Sun.
    finals: {
      from: '2027-09-24',
      to: '2027-09-26',
      track: 'High Springs BMX',
      where: 'High Springs, FL',
    },
  },
  {
    region: 'South Central',
    qualifiers: [
      ['TX', '2027-01-24', 'Pearland BMX'],
      ['LA', '2027-02-14', 'Twin City BMX'],
      ['TX', '2027-03-07', 'West Texas BMX'],
      ['TX', '2027-03-20', 'Capitol City BMX'],
      ['TX', '2027-04-02', 'Cowtown BMX'],
      ['NM', '2027-05-08', 'Duke City BMX'],
      ['AR', '2027-05-15', 'Cabot BMX'],
      ['TX', '2027-05-22', 'Sun City BMX'],
      ['KS', '2027-06-06', 'Park City BMX'],
      ['CO', '2027-06-12', 'Crown Mtn Park BMX'],
      ['TX', '2027-06-13', 'Wee-Chi-Tah BMX'],
      ['LA', '2027-06-26', 'Gretna BMX Raceway'],
      ['MO', '2027-06-26', 'Blue Springs BMX'],
      ['OK', '2027-07-17', 'Mayes County BMX'],
      ['CO', '2027-07-31', 'Dacono BMX'],
      ['MO', '2027-08-08', 'St. Peters BMX'],
    ],
    finals: {
      from: '2027-09-10',
      to: '2027-09-12',
      track: 'Hardesty National BMX Stadium',
      where: 'Tulsa, OK',
    },
  },
  {
    region: 'Northeast',
    qualifiers: [
      ['OH', '2027-02-28', 'Dayton Indoor BMX'],
      ['CT', '2027-05-08', 'T.R.A.C.K.'],
      ['VA', '2027-05-15', 'Richmond BMX'],
      ['MD', '2027-05-22', 'Chesapeake BMX'],
      ['NY', '2027-06-05', 'Upstate BMX'],
      ['OH', '2027-06-12', 'Hamilton BMX'],
      ['MA', '2027-06-13', 'Billerica BMX'],
      ['NY', '2027-06-19', 'South Towns BMX'],
      ['VA', '2027-06-19', 'Winchester BMX'],
      ['PA', '2027-06-27', 'Drake Well BMX'],
      ['NY', '2027-07-11', 'Kingston Point BMX'],
      ['PA', '2027-07-17', 'Trilogy Park BMX'],
      ['NJ', '2027-07-24', 'Egg Harbor Township BMX'],
      ['ON', '2027-07-31', 'Wolfe Creek BMX'],
      ['OH', '2027-08-07', 'Akron BMX'],
    ],
    finals: {
      from: '2027-09-10',
      to: '2027-09-12',
      track: 'Marysville BMX',
      where: 'Marysville, OH',
    },
  },
  {
    region: 'North Central',
    qualifiers: [
      ['IL', '2027-01-03', 'Rock Island Indoor'],
      ['WI', '2027-02-28', 'Northwoods Indoor BMX'],
      ['IN', '2027-03-21', 'Steel Wheels Indoor'],
      ['MN', '2027-04-11', 'Rum River BMX'],
      ['MI', '2027-06-05', 'Richfield Park BMX'],
      ['NE', '2027-06-06', 'Omaha BMX'],
      ['IL', '2027-06-13', 'The Hill BMX'],
      ['IN', '2027-06-26', 'Hire Park BMX'],
      ['ND', '2027-06-27', 'Red River BMX'],
      ['IL', '2027-07-10', 'Farmer City BMX'],
      ['MI', '2027-07-17', 'Rock City BMX'],
      ['MN', '2027-07-17', 'Green Lake BMX'],
      ['NE', '2027-07-18', 'Tri-City (NE) BMX'],
      ['MI', '2027-07-24', 'Marquette BMX'],
      ['WI', '2027-07-25', 'Central Wisc BMX'],
      ['SD', '2027-07-31', 'Rapid City BMX'],
      ['IA', '2027-08-01', 'CR BMX'],
      ['WI', '2027-08-14', 'Madtown BMX'],
      ['SD', '2027-08-21', 'Aberdeen BMX'],
    ],
    finals: {
      from: '2027-09-17',
      to: '2027-09-19',
      track: 'East Moline BMX',
      where: 'East Moline, IL',
    },
  },
  {
    region: 'Southwest',
    qualifiers: [
      ['AZ', '2027-01-23', 'Sports Park BMX'],
      ['CA', '2027-01-24', 'Metro BMX'],
      ['UT', '2027-01-30', 'Red Hills Indoor BMX'],
      ['NV', '2027-02-06', 'Boulder BMX Inc'],
      ['CA', '2027-02-20', 'Imperial Valley BMX'],
      ['AZ', '2027-03-06', 'Black Mountain BMX'],
      ['UT', '2027-03-27', 'Santa Clara BMX'],
      ['CA', '2027-04-17', 'Elkhorn BMX'],
      ['CA', '2027-05-02', 'Spreckels Park BMX'],
      ['CA', '2027-05-15', 'Apple Valley BMX'],
      ['CA', '2027-06-12', 'Bellflower BMX'],
      ['AZ', '2027-06-19', 'Show Low BMX'],
      ['NV', '2027-07-11', 'Carson City BMX'],
      ['NV', '2027-07-24', 'White Pine BMX'],
      ['CA', '2027-07-31', 'Manzanita Park BMX'],
      ['UT', '2027-08-21', 'Deseret Peak BMX'],
    ],
    finals: {
      from: '2027-09-17',
      to: '2027-09-19',
      track: 'Lemoore BMX',
      where: 'Lemoore, CA',
    },
  },
  {
    region: 'Northwest',
    qualifiers: [
      ['BC', '2027-02-06', 'Abbotsford Indoor BMX'],
      ['BC', '2027-05-02', 'Kamloops BMX'],
      ['WA', '2027-05-22', 'Moses Lake BMX'],
      ['OR', '2027-06-12', 'Rogue Valley BMX'],
      ['WY', '2027-06-26', 'Razor City BMX'],
      ['ID', '2027-06-27', 'Cherry Hill'],
      ['ID', '2027-07-09', 'Snake River BMX'],
      ['BC', '2027-07-10', 'Squamish BMX Racing'],
      ['WA', '2027-07-24', 'Bakerview'],
      ['WY', '2027-07-24', 'Mike Sedar BMX'],
      ['MT', '2027-08-01', 'Electric City BMX'],
      ['WA', '2027-08-14', 'Lincoln Park BMX'],
      ['OR', '2027-08-21', 'Smith Rock BMX'],
      ['ID', null, 'Idaho Indoor BMX'],
      ['WY', null, 'Southwest Wyoming Indoor BMX'],
    ],
    // The page prints 2026, a slip: the national schedule has Sep 24 to 26, 2027.
    finals: {
      from: '2027-09-24',
      to: '2027-09-26',
      track: 'Caldwell BMX',
      where: 'Caldwell, ID',
    },
  },
]

/**
 * Rough driving miles from Oak Mountain to the other Southeast qualifiers and
 * the finals, so
 * Moto can answer "within 200 miles" without guessing (it once left Bradley
 * out and put Circle City, no qualifier, in). By the usual interstate routes,
 * rounded to the nearest 5 or 10: rough.
 */
export const SOUTHEAST_MILES: Readonly<Record<string, number>> = {
  'Noonday BMX': 150,
  'Bradley BMX': 185,
  'Mag Ridge BMX Park': 255,
  'Shelby Farms BMX': 255,
  'Lexington BMX': 370,
  'High Springs BMX': 390,
  'Rock Hill BMX Supercross Track': 400,
  'Ancient City BMX': 470,
  'Triple Creek BMX': 530,
  'Capital City BMX': 560,
  'Okeeheelee BMX': 690,
}

const DAY = new Intl.DateTimeFormat('en-US', {
  weekday: 'short',
  month: 'short',
  day: 'numeric',
  timeZone: 'UTC',
})
const day = (iso: string) => DAY.format(new Date(`${iso}T12:00:00Z`))

/** A region's qualifiers on one line, then its finals. */
export function goldCupLines({
  region,
  qualifiers,
  finals,
}: GoldCupRegion): [string, string] {
  const each = qualifiers.map(
    ([state, date, track]) =>
      `${date ? `${day(date)}, 2027` : 'date not set yet'}, ${track} (${state})`,
  )
  return [
    `${region} qualifiers: ${each.join('; ')}`,
    `${region} Gold Cup Finals: ${day(finals.from)} to ${day(finals.to)}, 2027, ${finals.track}, ${finals.where}`,
  ]
}

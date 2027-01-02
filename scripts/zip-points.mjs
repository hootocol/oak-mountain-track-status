// Writes worker/zipPoints.data.ts from the Census Bureau's zip code list
// (user, 2027-01-02: zip codes to miles from the track, without sending
// anyone's zip to an outside service). The list is the Gazetteer file of
// ZIP Code Tabulation Areas, public domain:
// https://www2.census.gov/geo/docs/maps-data/data/gazetteer/2024_Gazetteer/2024_Gaz_zcta_national.zip
// Unzip it, then: node scripts/zip-points.mjs <path to 2024_Gaz_zcta_national.txt>
//
// Each zip's centre point is kept to a thousandth of a degree (a few
// hundred feet), as one fixed-width record per zip, in zip order, so a
// zip is found by halving (worker/zipPoints.ts) with nothing to parse.
import { readFileSync, writeFileSync } from 'node:fs'

const [source] = process.argv.slice(2)
if (!source) {
  console.error('Give the path to the Gazetteer .txt file.')
  process.exit(1)
}

const signed = (value, width) => {
  const thousandths = Math.round(Number(value) * 1000)
  if (!Number.isFinite(thousandths)) throw new Error(`Not a number: ${value}`)
  const digits = String(Math.abs(thousandths)).padStart(width, '0')
  if (digits.length > width) throw new Error(`Too wide: ${value}`)
  return (thousandths < 0 ? '-' : '+') + digits
}

const [header, ...rows] = readFileSync(source, 'utf8').trim().split(/\r?\n/)
const columns = header.split('\t').map((name) => name.trim())
const zipAt = columns.indexOf('GEOID')
const latAt = columns.indexOf('INTPTLAT')
const lonAt = columns.indexOf('INTPTLONG')
if ([zipAt, latAt, lonAt].includes(-1)) throw new Error('Columns not found')

const records = rows
  .map((row) => row.split('\t').map((cell) => cell.trim()))
  .filter((cells) => /^\d{5}$/.test(cells[zipAt]))
  .map(
    (cells) => cells[zipAt] + signed(cells[latAt], 5) + signed(cells[lonAt], 6),
  )
  .sort()

writeFileSync(
  new URL('../worker/zipPoints.data.ts', import.meta.url),
  `// Made by scripts/zip-points.mjs from the Census Bureau's 2024 Gazetteer
// zip code list (public domain). Don't edit it by hand.
// Each record: 5-digit zip, latitude and longitude in thousandths of a
// degree, signed and zero-padded: 18 characters, in zip order.
export const ZIP_RECORD = 18
export const ZIP_POINTS =
  '${records.join('')}'
`,
)
console.log(`${records.length} zips`)

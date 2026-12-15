import { useEffect, useState } from 'react'
import { Holiday, type HolidayLook } from '../shared/holidays'

/** The drawings in `src/holidays/`, by file name. */
export const HolidayArt = {
  NEW_YEARS_EVE: 'new_years_eve',
  NEW_YEARS_DAY: 'new_years_day',
  VALENTINES: 'valentines',
  ST_PATRICKS: 'st_patricks',
  GOOD_FRIDAY: 'good_friday',
  HOLY_SATURDAY: 'holy_saturday',
  EASTER: 'easter',
  FLAG_HALF_STAFF: 'flag_half_staff',
  FLAG_FULL_STAFF: 'flag_full_staff',
  FOURTH_OF_JULY: 'fourth_of_july',
  FOURTH_OF_JULY_NIGHT: 'fourth_of_july_night',
  HALLOWEEN: 'halloween',
  THANKSGIVING: 'thanksgiving',
  CHRISTMAS_EVE: 'christmas_eve',
  CHRISTMAS: 'christmas',
  /** Santa and his reindeer, flying across the whole top of the page. */
  SANTA: 'santa',
} as const
export type HolidayArt = (typeof HolidayArt)[keyof typeof HolidayArt]

const ART_FOR: Record<Holiday, HolidayArt> = {
  [Holiday.NEW_YEARS_EVE]: HolidayArt.NEW_YEARS_EVE,
  [Holiday.NEW_YEARS_DAY]: HolidayArt.NEW_YEARS_DAY,
  [Holiday.VALENTINES]: HolidayArt.VALENTINES,
  [Holiday.ST_PATRICKS]: HolidayArt.ST_PATRICKS,
  [Holiday.GOOD_FRIDAY]: HolidayArt.GOOD_FRIDAY,
  [Holiday.HOLY_SATURDAY]: HolidayArt.HOLY_SATURDAY,
  [Holiday.EASTER]: HolidayArt.EASTER,
  [Holiday.MEMORIAL_DAY]: HolidayArt.FLAG_FULL_STAFF,
  [Holiday.FOURTH_OF_JULY]: HolidayArt.FOURTH_OF_JULY,
  [Holiday.HALLOWEEN]: HolidayArt.HALLOWEEN,
  [Holiday.VETERANS_DAY]: HolidayArt.FLAG_FULL_STAFF,
  [Holiday.THANKSGIVING]: HolidayArt.THANKSGIVING,
  [Holiday.CHRISTMAS_EVE]: HolidayArt.CHRISTMAS_EVE,
  [Holiday.CHRISTMAS]: HolidayArt.CHRISTMAS,
}

/** Which drawing a holiday look shows at the top of the front page. */
export function holidayArt(look: HolidayLook): HolidayArt {
  if (look.halfStaff) return HolidayArt.FLAG_HALF_STAFF
  if (look.dark) return HolidayArt.FOURTH_OF_JULY_NIGHT
  return ART_FOR[look.holiday]
}

/** Each drawing is its own file, loaded only on its day. */
const DRAWINGS = import.meta.glob<string>('./holidays/*.svg', {
  query: '?raw',
  import: 'default',
})

/**
 * A drawing's markup once it has loaded, or null (none asked for, still
 * loading, or offline before it was ever saved: then the day looks like any
 * other). Never the last drawing while the next one loads.
 */
export function useDrawing(art: HolidayArt | null): string | null {
  const [drawing, setDrawing] = useState<{
    art: HolidayArt
    svg: string
  } | null>(null)

  useEffect(() => {
    const load = art && DRAWINGS[`./holidays/${art}.svg`]
    if (!load) return
    let current = true
    load()
      .then((svg) => {
        if (current) setDrawing({ art, svg })
      })
      .catch(() => {})
    return () => {
      current = false
    }
  }, [art])

  return drawing && drawing.art === art ? drawing.svg : null
}

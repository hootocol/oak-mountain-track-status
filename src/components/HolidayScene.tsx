import { Holiday, holidayAt, type HolidayLook } from '../../shared/holidays'
import { HolidayArt, holidayArt, useDrawing } from '../holidayArt'
import { Path } from '../navigation'
import { useNow } from '../useNow'

/**
 * The holiday dressing at the top of the front page (user, 2026-12-14):
 * drawn behind the status, so the words stay on top. The drawings are the
 * site's own files, never anything a visitor or the track staff wrote.
 */
export function HolidayScene({ look }: { look: HolidayLook | null }) {
  const svg = useDrawing(look ? holidayArt(look) : null)
  if (!look || !svg) return null
  return (
    <div
      className="holiday"
      data-holiday={look.holiday}
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  )
}

/**
 * Santa on Christmas Eve, flying high across the whole top of the front
 * page, over the header, back and forth (user, 2026-12-14). Its own clock,
 * so the rest of the site isn't redrawn every minute.
 */
export function HolidaySky({ path }: { path: string }) {
  const now = useNow()
  const flying =
    path === Path.HOME && holidayAt(now)?.holiday === Holiday.CHRISTMAS_EVE
  const svg = useDrawing(flying ? HolidayArt.SANTA : null)
  if (!flying || !svg) return null
  return (
    <div className="holiday-sky" aria-hidden="true">
      <div className="holiday-sky__santa">
        <div
          className="holiday-sky__turn"
          dangerouslySetInnerHTML={{ __html: svg }}
        />
      </div>
    </div>
  )
}

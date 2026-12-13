import type { Slot } from '../raceSlots'
import { formatClock } from '../../shared/trackTime'

/** "9:00 am", with the am set small. */
function Clock({ time }: { time: string }) {
  const [clock, half] = formatClock(time).split(' ')
  return (
    <span className="slots__clock">
      {clock} <small>{half}</small>
    </span>
  )
}

/** Times down a list, or as tiles across the top of race day. */
export function TimeSlots({
  slots,
  label,
  tiles,
}: {
  slots: Slot[]
  label: string
  tiles?: boolean
}) {
  return (
    <ol className={tiles ? 'slots slots--tiles' : 'slots'} aria-label={label}>
      {slots.map((slot) => (
        <li
          key={slot.what}
          className={
            slot.isClinic ? 'slots__slot slots__slot--clinic' : 'slots__slot'
          }
        >
          <Clock time={slot.time} />
          <span className="slots__text">
            <span className="slots__what">{slot.what}</span>
            {slot.note && <span className="slots__note">{slot.note}</span>}
          </span>
        </li>
      ))}
    </ol>
  )
}

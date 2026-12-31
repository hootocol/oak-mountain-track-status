import { datePlate } from '../../shared/trackTime'

/** A race's date as a yellow number plate: the weekday over the day. */
export function DatePlate({ date }: { date: string }) {
  const plate = datePlate(date)
  return (
    <span className="date-plate" aria-hidden="true">
      <span>{plate.weekday}</span>
      <span>{plate.day}</span>
    </span>
  )
}

/** A month's name between previous and next buttons; no going back before this month. */
export function MonthHead({
  title,
  isThisMonth,
  step,
  Heading,
}: {
  title: string
  isThisMonth: boolean
  step: (by: number) => void
  Heading: 'h2' | 'h3'
}) {
  return (
    <div className="calendar__head">
      <button
        type="button"
        className="calendar__step"
        onClick={() => step(-1)}
        disabled={isThisMonth}
        aria-label="Previous month"
      >
        ‹
      </button>
      <Heading className="calendar__month">{title}</Heading>
      <button
        type="button"
        className="calendar__step"
        onClick={() => step(1)}
        aria-label="Next month"
      >
        ›
      </button>
    </div>
  )
}

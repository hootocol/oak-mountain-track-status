/** One box: what it counts over, its number, and any line under the number. */
export interface Total {
  label: string
  count: string
  detail?: string
}

/**
 * Today's, the last 7 days' and the last 30 days' numbers side by side in
 * boxes, the numbers lined up along the bottom, the same on every admin card
 * that has them (user, 2026-12-15).
 */
export function Totals({ totals }: { totals: readonly Total[] }) {
  return (
    <dl className="totals">
      {totals.map(({ label, count, detail }) => (
        <div key={label} className="totals__item">
          <dt>{label}</dt>
          <dd className="totals__count">{count}</dd>
          {detail && <dd className="totals__detail">{detail}</dd>}
        </div>
      ))}
    </dl>
  )
}

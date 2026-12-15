/** The labels on the today, 7-day and 30-day boxes, the same on every card. */
export const TotalsWords = {
  TODAY: 'Today',
  lastDays: (days: number) => `Last ${days} days`,
} as const

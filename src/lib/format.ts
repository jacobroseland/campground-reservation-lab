const usd = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
})

/** Prices are stored as integer cents and formatted only for display. */
export function formatPrice(cents: number): string {
  return usd.format(cents / 100)
}

const longDate = new Intl.DateTimeFormat('en-US', {
  weekday: 'short',
  month: 'short',
  day: 'numeric',
  // The ISO date is read as a UTC day, so the label never shifts with the
  // viewer's zone: a calendar day is the same day everywhere.
  timeZone: 'UTC',
})

/** '2026-12-05' as 'Sat, Dec 5'. */
export function formatCalendarDate(isoDate: string): string {
  const [year, month, day] = isoDate.split('-').map(Number)
  return longDate.format(new Date(Date.UTC(year, month - 1, day)))
}

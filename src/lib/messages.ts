import { countNights, type DateProblem, type DateSearchState } from './dates'

const FIELD_NAME = { checkIn: 'Check-in', checkOut: 'Check-out' } as const

/**
 * The sentence for a problem code. Logic returns codes and this is the only
 * place that decides wording, so changing or translating messages never
 * touches the validation.
 */
export function describeProblem(problem: DateProblem): string {
  const field = FIELD_NAME[problem.field]
  switch (problem.code) {
    case 'missing':
      return `Add a ${field.toLowerCase()} date to search.`
    case 'malformed':
      return `${field} must be a date like 2027-07-10.`
    case 'same-day':
      return 'Check-out must be at least one night after check-in.'
    case 'before-check-in':
      return 'Check-out must be after check-in.'
  }
}

export function plural(count: number, word: string): string {
  return `${count} ${word}${count === 1 ? '' : 's'}`
}

/** The one-line result summary announced by the page's status region. */
export function summarizeSearch(
  state: DateSearchState,
  siteCount: number,
): string {
  if (state.status === 'invalid') return 'Fix the dates to search availability.'
  if (state.status === 'none') return `${plural(siteCount, 'site')}.`

  const { checkIn, checkOut } = state.range
  const nights = plural(countNights(state.range), 'night')
  const dates = `from ${checkIn} to ${checkOut} (${nights})`
  return siteCount === 0
    ? `No sites available ${dates}.`
    : `${plural(siteCount, 'site')} available ${dates}.`
}

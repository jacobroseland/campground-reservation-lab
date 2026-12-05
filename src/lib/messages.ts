import { countNights, type DateProblem, type DateSearchState } from './dates'
import {
  MAX_GUESTS,
  type FilterProblem,
  type FilterState,
  type SiteFilters,
} from './filters'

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

/**
 * The one-line result summary announced by the page's status region. Filters
 * are optional so date-only callers stay as they were.
 */
export function summarizeSearch(
  state: DateSearchState,
  siteCount: number,
  filters: FilterState = { status: 'none' },
): string {
  const badDates = state.status === 'invalid'
  const badFilters = filters.status === 'invalid'
  if (badDates && badFilters) return 'Fix the dates and filters to search.'
  if (badDates) return 'Fix the dates to search availability.'
  if (badFilters) return 'Fix the filters to search.'

  const suffix =
    filters.status === 'valid'
      ? ` Filters: ${describeFilters(filters.filters)}.`
      : ''

  if (state.status === 'none') {
    return siteCount === 0 && suffix
      ? `No sites match.${suffix}`
      : `${plural(siteCount, 'site')}.${suffix}`
  }

  const { checkIn, checkOut } = state.range
  const nights = plural(countNights(state.range), 'night')
  const dates = `from ${checkIn} to ${checkOut} (${nights})`
  return siteCount === 0
    ? `No sites available ${dates}.${suffix}`
    : `${plural(siteCount, 'site')} available ${dates}.${suffix}`
}

/** The sentence for a filter problem, like `describeProblem` for dates. */
export function describeFilterProblem(problem: FilterProblem): string {
  switch (problem.field) {
    case 'type':
      return 'Site type must be tent or RV.'
    case 'hookups':
      return 'Hookups can only be set to yes.'
    case 'guests':
      return problem.code === 'out-of-range'
        ? `Guests must be between 1 and ${MAX_GUESTS}.`
        : 'Guests must be a whole number, like 4.'
  }
}

/**
 * A short phrase for the active filters, such as
 * "RV sites, sleeping 4 or more, with hookups". Empty when none are set.
 */
export function describeFilters(filters: SiteFilters): string {
  const parts: string[] = []
  if (
    filters.type !== undefined ||
    filters.minGuests !== undefined ||
    filters.hookups
  ) {
    parts.push(
      filters.type === 'rv'
        ? 'RV sites'
        : filters.type === 'tent'
          ? 'Tent sites'
          : 'Sites',
    )
  }
  if (filters.minGuests !== undefined) {
    parts.push(`sleeping ${filters.minGuests} or more`)
  }
  if (filters.hookups) parts.push('with hookups')
  return parts.join(', ')
}

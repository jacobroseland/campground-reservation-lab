import {
  evaluateDateSearch,
  rangesOverlap,
  type DateProblem,
  type DateSearchParams,
} from './dates'
import type { DateRange, Reservation, Site } from './types'

/**
 * Sites with no reservation overlapping `range`. With no range, every site.
 * Pure: data in, data out, so it needs no server to test.
 */
export function findAvailableSites(
  sites: readonly Site[],
  reservations: readonly Reservation[],
  range?: DateRange,
): Site[] {
  if (!range) return [...sites]
  return sites.filter(
    (site) =>
      !reservations.some(
        (reservation) =>
          reservation.siteId === site.id && rangesOverlap(reservation, range),
      ),
  )
}

/** What the server function's handler receives after validation. */
export interface AvailabilityInput {
  range?: DateRange
}

/** Thrown for input the server must not act on. */
export class InvalidSearchError extends Error {
  readonly problems: DateProblem[]

  constructor(message: string, problems: DateProblem[] = []) {
    super(message)
    this.name = 'InvalidSearchError'
    this.problems = problems
  }
}

/**
 * The server function's validator. Unlike the route, which turns bad input
 * into messages, a direct call with bad input is an error, so this throws.
 * The parameter is typed for callers, but the checks assume nothing: at
 * runtime it can be anything a client sends.
 */
export function parseAvailabilityInput(
  input: DateSearchParams | undefined,
): AvailabilityInput {
  if (input === undefined) return {}
  const value: unknown = input
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new InvalidSearchError('Search input must be an object.')
  }
  const { checkIn, checkOut } = value as Record<string, unknown>
  for (const [name, field] of [
    ['checkIn', checkIn],
    ['checkOut', checkOut],
  ] as const) {
    if (field !== undefined && typeof field !== 'string') {
      throw new InvalidSearchError(`${name} must be a string.`)
    }
  }

  const state = evaluateDateSearch(
    checkIn as string | undefined,
    checkOut as string | undefined,
  )
  if (state.status === 'none') return {}
  if (state.status === 'valid') return { range: state.range }
  throw new InvalidSearchError(
    `Invalid date search: ${state.problems
      .map((problem) => `${problem.field} ${problem.code}`)
      .join(', ')}.`,
    state.problems,
  )
}

/** The site with this exact slug, or undefined. Slugs are matched exactly: no case folding. */
export function findSiteBySlug(
  sites: readonly Site[],
  slug: string,
): Site | undefined {
  return sites.find((site) => site.slug === slug)
}

/** What the single-site server function's handler receives after validation. */
export interface SiteLookupInput extends AvailabilityInput {
  slug: string
}

/**
 * Validator for looking up one site, optionally with dates. Dates follow the
 * same rules as `parseAvailabilityInput`; the slug only has to be a string,
 * because an unknown slug is a normal "not found", not a bad request.
 */
export function parseSiteLookupInput(
  input: (DateSearchParams & { slug: string }) | undefined,
): SiteLookupInput {
  const value: unknown = input
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new InvalidSearchError('Site lookup input must be an object.')
  }
  const { slug, ...dates } = value as Record<string, unknown>
  if (typeof slug !== 'string') {
    throw new InvalidSearchError('slug must be a string.')
  }
  return { slug, ...parseAvailabilityInput(dates as DateSearchParams) }
}

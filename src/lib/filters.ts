import {
  normalizeDateSearch,
  normalizeParam,
  type DateSearchParams,
} from './dates'
import type { Site, SiteType } from './types'

/**
 * Campsite filters: site type, number of guests, hookups.
 *
 * Same shape as the date search in dates.ts: raw strings from the URL are
 * normalized (never throws), then evaluated into 'none', 'valid' or 'invalid'
 * (data, with problem codes), and wording lives in messages.ts. Filtering
 * itself is a pure function, so it needs no server to test.
 */

/** Most guests a filter accepts. A sanity cap: no site sleeps this many. */
export const MAX_GUESTS = 20

/** The raw filter values as they appear in the URL or a server call. */
export interface FilterSearchParams {
  type?: string
  /**
   * A number when the text is exactly a number (`4`), because the router
   * writes numbers into the URL as-is (`guests=4`) but quotes numeric-looking
   * strings (`guests=%224%22`). Anything else stays a string.
   */
  guests?: string | number
  hookups?: string
}

/** The whole search: dates and filters together. */
export type SiteSearchParams = DateSearchParams & FilterSearchParams

/** A validated filter. A missing field means "any". */
export interface SiteFilters {
  type?: SiteType
  /** Sites that sleep at least this many. */
  minGuests?: number
  /** True means only sites with hookups. Never "false": hookups is "only" or "any". */
  hookups?: true
}

export type FilterProblem =
  | { field: 'type' | 'hookups'; code: 'malformed' }
  | { field: 'guests'; code: 'malformed' | 'out-of-range' }

export type FilterState =
  | { status: 'none' }
  | { status: 'valid'; filters: SiteFilters }
  | { status: 'invalid'; problems: FilterProblem[] }

const WHOLE_NUMBER = /^\d+$/

/**
 * Decides what the filter values mean. Returns data and never throws. Blank
 * values count as missing. Values are case-sensitive and exact ('rv', not
 * 'RV'), so a given filter has one canonical URL.
 */
export function evaluateFilters(params: FilterSearchParams): FilterState {
  const type = params.type?.trim() || undefined
  const guests =
    params.guests === undefined
      ? undefined
      : String(params.guests).trim() || undefined
  const hookups = params.hookups?.trim() || undefined
  if (type === undefined && guests === undefined && hookups === undefined) {
    return { status: 'none' }
  }

  const problems: FilterProblem[] = []
  const filters: SiteFilters = {}

  if (type !== undefined) {
    if (type === 'tent' || type === 'rv') filters.type = type
    else problems.push({ field: 'type', code: 'malformed' })
  }

  if (guests !== undefined) {
    if (!WHOLE_NUMBER.test(guests)) {
      problems.push({ field: 'guests', code: 'malformed' })
    } else {
      const count = Number(guests)
      if (count < 1 || count > MAX_GUESTS) {
        problems.push({ field: 'guests', code: 'out-of-range' })
      } else {
        filters.minGuests = count
      }
    }
  }

  if (hookups !== undefined) {
    if (hookups === 'yes') filters.hookups = true
    else problems.push({ field: 'hookups', code: 'malformed' })
  }

  return problems.length > 0
    ? { status: 'invalid', problems }
    : { status: 'valid', filters }
}

/**
 * The URL form of a guest count: a number when the text is exactly what that
 * number prints as (`4`, `0`, `4.5`, `-1`), else the text as it was (`abc`,
 * `04`, `1e1`). The router writes numbers into the URL as-is but quotes
 * numeric-looking strings, so this keeps URLs clean, including for values
 * that are then judged invalid.
 */
function guestsForUrl(text: string | undefined): string | number | undefined {
  if (text === undefined) return undefined
  const number = Number(text)
  return Number.isFinite(number) && String(number) === text ? number : text
}

/**
 * The filter part of a route's `validateSearch`: only normalizes types (the
 * router turns `?guests=4` into the number 4) and never throws.
 */
export function normalizeFilterSearch(
  raw: Record<string, unknown>,
): FilterSearchParams {
  return {
    type: normalizeParam(raw.type),
    guests: guestsForUrl(normalizeParam(raw.guests)),
    hookups: normalizeParam(raw.hookups),
  }
}

/**
 * Dates and filters together, for any route that should keep the whole search
 * in its URL, such as the campsite list and a campsite's detail page (which
 * carries the filters so "Back to campsites" can restore them).
 */
export function normalizeSiteSearch(
  raw: Record<string, unknown>,
): SiteSearchParams {
  return { ...normalizeDateSearch(raw), ...normalizeFilterSearch(raw) }
}

/** True when any filter value is present, valid or not. */
export function hasFilterParams(params: FilterSearchParams): boolean {
  return (
    params.type !== undefined ||
    params.guests !== undefined ||
    params.hookups !== undefined
  )
}

/** Valid filters back to canonical URL values. The inverse of `evaluateFilters`. */
export function filtersToSearch(filters: SiteFilters): FilterSearchParams {
  return {
    type: filters.type,
    guests: filters.minGuests,
    hookups: filters.hookups ? 'yes' : undefined,
  }
}

/** The filters a site can fail. Named after the filter fields. */
export type UnmetFilter = 'type' | 'guests' | 'hookups'

/**
 * Which of the given filters a site does not satisfy, in a fixed order. Empty
 * means the site matches. Each filter looks at its own field only: choosing a
 * type says nothing about hookups, so a hypothetical tent site with hookups
 * matches "tent" and "hookups" alike.
 */
export function unmetFilters(site: Site, filters: SiteFilters): UnmetFilter[] {
  const unmet: UnmetFilter[] = []
  if (filters.type !== undefined && site.type !== filters.type) {
    unmet.push('type')
  }
  if (
    filters.minGuests !== undefined &&
    site.maxOccupancy < filters.minGuests
  ) {
    unmet.push('guests')
  }
  if (filters.hookups === true && !site.hasHookups) unmet.push('hookups')
  return unmet
}

/** Sites that pass every filter, in their original order. */
export function filterSites(
  sites: readonly Site[],
  filters: SiteFilters,
): Site[] {
  return sites.filter((site) => unmetFilters(site, filters).length === 0)
}

import { findAvailableSites, type AvailabilityInput } from './availability'
import { findSiteBySlug } from './availability'
import { filterSites } from './filters'
import { tonightStatus, type TonightInfo } from './tonight'
import type { Reservation, Site } from './types'

export interface SearchResult {
  sites: Site[]
  /**
   * Present only when no dates were searched: then every site matching the
   * filters is listed, with its status for tonight. With dates, the list is
   * exactly the sites free for the whole stay and there is nothing to add.
   */
  tonight?: TonightInfo
}

/**
 * The search, as a pure function of data and "today" so it can be tested on
 * any day. Filters and availability are both "must pass", so their order
 * doesn't change the result.
 */
export function runSearch(
  sites: readonly Site[],
  reservations: readonly Reservation[],
  input: AvailabilityInput,
  today: string,
): SearchResult {
  const matched = filterSites(
    findAvailableSites(sites, reservations, input.range),
    input.filters ?? {},
  )
  return input.range
    ? { sites: matched }
    : { sites: matched, tonight: tonightStatus(matched, reservations, today) }
}

export interface SiteLookupResult {
  /** Null when no site has this slug. */
  site: Site | null
  /** Null when no dates were given (or there is no site); else whether it is free. */
  available: boolean | null
  /** Tonight's status for this site; present only when no dates were given. */
  tonight: TonightInfo | null
}

/**
 * One site by slug. Without dates it reports tonight with the same function,
 * the same reservations and the same "today" as the list, so a card and its
 * detail page can't disagree.
 */
export function runSiteLookup(
  sites: readonly Site[],
  reservations: readonly Reservation[],
  input: AvailabilityInput & { slug: string },
  today: string,
): SiteLookupResult {
  const site = findSiteBySlug(sites, input.slug)
  if (!site) return { site: null, available: null, tonight: null }
  if (!input.range) {
    return {
      site,
      available: null,
      tonight: tonightStatus([site], reservations, today),
    }
  }
  return {
    site,
    available:
      findAvailableSites([site], reservations, input.range).length === 1,
    tonight: null,
  }
}

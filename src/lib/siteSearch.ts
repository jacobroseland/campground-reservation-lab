import { findAvailableSites, type AvailabilityInput } from './availability'
import { findSiteBySlug } from './availability'
import { filterSites, unmetFilters, type UnmetFilter } from './filters'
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

/**
 * Why a site is dimmed on the map. The two reasons are kept apart on purpose:
 * a site can fail the visitor's filters, be booked for their dates, or both,
 * and the visitor needs to know which to change.
 */
export interface SiteMapStatus {
  /** Filters the site does not satisfy. Empty when it matches (or no filters). */
  unmet: UnmetFilter[]
  /** True only when dates were searched and a reservation overlaps them. */
  bookedForDates: boolean
}

export interface MapSearchResult {
  /** Every site, matching or not: the map always shows the whole campground. */
  sites: Site[]
  /** Keyed by site id. */
  statuses: Record<string, SiteMapStatus>
  /** Present only when no dates were searched; covers every site. */
  tonight?: TonightInfo
}

/**
 * Like `runSearch`, but nothing is removed: each site says whether it fails
 * the filters and whether it is booked for the dates. Uses the same filter and
 * overlap functions as the list, so the map and the list cannot disagree.
 */
export function runMapSearch(
  sites: readonly Site[],
  reservations: readonly Reservation[],
  input: AvailabilityInput,
  today: string,
): MapSearchResult {
  const free = new Set(
    findAvailableSites(sites, reservations, input.range).map((site) => site.id),
  )
  const statuses: Record<string, SiteMapStatus> = {}
  for (const site of sites) {
    statuses[site.id] = {
      unmet: unmetFilters(site, input.filters ?? {}),
      bookedForDates: input.range !== undefined && !free.has(site.id),
    }
  }
  return {
    sites: [...sites],
    statuses,
    ...(input.range
      ? {}
      : { tonight: tonightStatus(sites, reservations, today) }),
  }
}

import { createServerFn } from '@tanstack/react-start'
import {
  parseAvailabilityInput,
  parseSiteLookupInput,
} from '../lib/availability'
import { todayAtCampground } from '../lib/campground'
import {
  runMapSearch,
  runSearch,
  runSiteLookup,
  type MapSearchResult,
  type SearchResult,
  type SiteLookupResult,
} from '../lib/siteSearch'
import { reservations, sites } from './mockDb.server'
import { rollingReservations } from './rollingReservations.server'

export type { MapSearchResult, SearchResult, SiteLookupResult }

/**
 * The reservations as of today at the campground: the fixed mock ones plus
 * the rolling demo ones. The clock is read here and nowhere else, so both
 * server functions use the same "today" and the same list, and everything
 * below this is pure and testable.
 */
function currentReservations(now: Date) {
  const today = todayAtCampground(now)
  return {
    today,
    reservations: [
      ...reservations,
      ...rollingReservations(today, sites, reservations),
    ],
  }
}

/**
 * Sites available for the given dates and matching the given filters. With
 * neither, every site. With no dates, each site also carries its status for
 * tonight (see `runSearch`).
 *
 * - Called on the server (during SSR) this is a plain function call. Called in
 *   the browser, Start turns it into an HTTP request to a generated endpoint.
 * - `.validator` runs on the server before the handler, on every call, so the
 *   server never trusts what the browser validated.
 * - The handler is replaced by an RPC stub in the client build, and the
 *   `.server` imports it uses are pruned with it.
 */
export const searchSites = createServerFn({ method: 'GET' })
  .validator(parseAvailabilityInput)
  .handler(async ({ data }): Promise<SearchResult> => {
    const { today, reservations: all } = currentReservations(new Date())
    return runSearch(sites, all, data, today)
  })

/** One site by slug, plus whether it is free for the dates, when given. */
export const getSite = createServerFn({ method: 'GET' })
  .validator(parseSiteLookupInput)
  .handler(async ({ data }): Promise<SiteLookupResult> => {
    const { today, reservations: all } = currentReservations(new Date())
    return runSiteLookup(sites, all, data, today)
  })

/**
 * Every site with its map status for the given dates and filters (see
 * `runMapSearch`). Same validator and same "today" as `searchSites`.
 */
export const searchMap = createServerFn({ method: 'GET' })
  .validator(parseAvailabilityInput)
  .handler(async ({ data }): Promise<MapSearchResult> => {
    const { today, reservations: all } = currentReservations(new Date())
    return runMapSearch(sites, all, data, today)
  })

import { createServerFn } from '@tanstack/react-start'
import {
  findAvailableSites,
  findSiteBySlug,
  parseAvailabilityInput,
  parseSiteLookupInput,
} from '../lib/availability'
import { filterSites } from '../lib/filters'
import type { Site } from '../lib/types'
import { reservations, sites } from './mockDb.server'

/**
 * Sites available for the given dates and matching the given filters. With
 * neither, every site. Filters and availability are both "must pass", so the
 * order they are applied in doesn't change the result.
 *
 * - Called on the server (during SSR) this is a plain function call. Called in
 *   the browser, Start turns it into an HTTP request to a generated endpoint.
 * - `.validator` runs on the server before the handler, on every call, so the
 *   server never trusts what the browser validated.
 * - The handler is replaced by an RPC stub in the client build, and the
 *   `.server` import it uses is pruned with it.
 */
export const searchSites = createServerFn({ method: 'GET' })
  .validator(parseAvailabilityInput)
  .handler(async ({ data }) =>
    filterSites(
      findAvailableSites(sites, reservations, data.range),
      data.filters ?? {},
    ),
  )

export interface SiteLookupResult {
  /** Null when no site has this slug. */
  site: Site | null
  /** Null when no dates were given (or there is no site); else whether it is free. */
  available: boolean | null
}

/** One site by slug, plus whether it is free for the dates, when given. */
export const getSite = createServerFn({ method: 'GET' })
  .validator(parseSiteLookupInput)
  .handler(async ({ data }): Promise<SiteLookupResult> => {
    const site = findSiteBySlug(sites, data.slug)
    if (!site) return { site: null, available: null }
    if (!data.range) return { site, available: null }
    const available =
      findAvailableSites([site], reservations, data.range).length === 1
    return { site, available }
  })

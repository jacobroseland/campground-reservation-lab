import { createServerFn } from '@tanstack/react-start'
import { findAvailableSites, parseAvailabilityInput } from '../lib/availability'
import { reservations, sites } from './mockDb.server'

/**
 * Sites available for the given dates, or every site when no dates are given.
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
    findAvailableSites(sites, reservations, data.range),
  )

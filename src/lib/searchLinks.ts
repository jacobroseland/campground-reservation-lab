import { evaluateDateSearch } from './dates'
import {
  evaluateFilters,
  filtersToSearch,
  type SiteFilters,
  type SiteSearchParams,
} from './filters'
import type { DateRange } from './types'

/** The valid parts of a search, as typed values. */
export interface ValidSearch {
  range?: DateRange
  filters?: SiteFilters
}

/**
 * Keeps what is usable from a URL's search: valid dates (both of them) and
 * valid filters. Each half is judged on its own, so a bad date doesn't throw
 * away good filters, and the other way round.
 */
export function validPartsOf(search: SiteSearchParams): ValidSearch {
  const dates = evaluateDateSearch(search.checkIn, search.checkOut)
  const filters = evaluateFilters(search)
  return {
    ...(dates.status === 'valid' ? { range: dates.range } : {}),
    ...(filters.status === 'valid' ? { filters: filters.filters } : {}),
  }
}

/**
 * URL search values for a link that carries the search to another page (list
 * to map, map back to list, either to a detail page). Invalid values are left
 * out, so a link never carries something the next page would reject.
 */
export function searchForLinks({
  range,
  filters,
}: ValidSearch): SiteSearchParams {
  return {
    checkIn: range?.checkIn,
    checkOut: range?.checkOut,
    ...(filters ? filtersToSearch(filters) : {}),
  }
}

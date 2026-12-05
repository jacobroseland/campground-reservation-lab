import { countNights } from './dates'
import type { DateRange } from './types'

export interface LodgingEstimate {
  nights: number
  /** Integer cents: nights x nightly rate. */
  subtotalCents: number
}

/**
 * Estimated lodging subtotal for a valid date range: whole nights times the
 * nightly rate. Taxes, fees and any other charges are not modeled, so callers
 * must say they are not included.
 */
export function estimateLodging(
  nightlyPriceCents: number,
  range: DateRange,
): LodgingEstimate {
  const nights = countNights(range)
  return { nights, subtotalCents: nights * nightlyPriceCents }
}

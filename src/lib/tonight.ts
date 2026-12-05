import { addDays, rangesOverlap } from './dates'
import type { DateRange, Reservation, Site } from './types'

export type TonightStatus = 'available' | 'booked'

/**
 * Tonight's status for a result list, keyed by site id. Only these two words
 * leave the server: never the reservations or their dates.
 */
export interface TonightInfo {
  /** The campground's calendar date the status is for ('YYYY-MM-DD'). */
  date: string
  statuses: Record<string, TonightStatus>
}

/** The night that begins on `today`: check-in today, check-out tomorrow. */
export function tonightRange(today: string): DateRange {
  return { checkIn: today, checkOut: addDays(today, 1) }
}

/**
 * Whether each site is free for the night that begins on `today`. Uses the
 * same half-open overlap rule as date searches, so a stay checking out today
 * leaves the site free tonight, and the pill can never disagree with a search
 * for tonight's dates.
 */
export function tonightStatus(
  sites: readonly Site[],
  reservations: readonly Reservation[],
  today: string,
): TonightInfo {
  const night = tonightRange(today)
  const statuses: Record<string, TonightStatus> = {}
  for (const site of sites) {
    const booked = reservations.some(
      (reservation) =>
        reservation.siteId === site.id && rangesOverlap(reservation, night),
    )
    statuses[site.id] = booked ? 'booked' : 'available'
  }
  return { date: today, statuses }
}

import { addDays, rangesOverlap } from '../lib/dates'
import type { Reservation, Site } from '../lib/types'

/**
 * DEMO DATA ONLY. The fixed mock reservations are all in 2027, so on any other
 * day every site would read "Available tonight". These few reservations are
 * built from today's date so both pills always appear. They exist only in the
 * mock: how a real database is seeded is decided separately, later.
 *
 * Collisions: a rolling reservation is only placed on a site with no fixed
 * reservation within a week either side of today, so it can never overlap a
 * fixed one (this matters when "today" is itself in July 2027), and each site
 * gets at most one, so rolling ones can't overlap each other. A final check
 * throws if that is ever wrong, so a mistake can't go unnoticed.
 */
const GUARD_DAYS = 7

export function rollingReservations(
  today: string,
  sites: readonly Site[],
  fixed: readonly Reservation[],
): Reservation[] {
  const window = {
    checkIn: addDays(today, -GUARD_DAYS),
    checkOut: addDays(today, GUARD_DAYS + 1),
  }
  const free = sites.filter(
    (site) =>
      !fixed.some(
        (reservation) =>
          reservation.siteId === site.id && rangesOverlap(reservation, window),
      ),
  )

  // In this order: booked tonight, stay ending today (free tonight, the
  // same-day turnover), stay starting tomorrow (free tonight).
  const stays = [
    { checkIn: addDays(today, -1), checkOut: addDays(today, 2) },
    { checkIn: addDays(today, -3), checkOut: today },
    { checkIn: addDays(today, 1), checkOut: addDays(today, 4) },
  ]
  const rolling = stays.flatMap((stay, index) =>
    free[index]
      ? [
          {
            id: `mock-res-rolling-${index + 1}`,
            siteId: free[index].id,
            ...stay,
          },
        ]
      : [],
  )

  assertNoOverlaps([...fixed, ...rolling])
  return rolling
}

/** Throws if two reservations for the same site overlap. */
export function assertNoOverlaps(reservations: readonly Reservation[]): void {
  reservations.forEach((a, i) =>
    reservations.slice(i + 1).forEach((b) => {
      if (a.siteId === b.siteId && rangesOverlap(a, b)) {
        throw new Error(
          `Mock reservations ${a.id} and ${b.id} overlap on ${a.siteId}.`,
        )
      }
    }),
  )
}

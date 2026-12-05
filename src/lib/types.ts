export type SiteType = 'tent' | 'rv'

export interface Site {
  id: string
  name: string
  /**
   * Readable, permanent URL key, e.g. 'fern-hollow'. Lowercase letters, digits
   * and single hyphens. Unlike `id`, it means the same thing in every data
   * source, so links and bookmarks survive a change of source.
   */
  slug: string
  /** Short fictional blurb. Must not claim amenities we haven't decided on. */
  description: string
  type: SiteType
  maxOccupancy: number
  hasHookups: boolean
  /** Integer cents. Format with Intl.NumberFormat only when displaying. */
  nightlyPriceCents: number
}

/** A calendar-day range as ISO strings. `checkOut` is exclusive. */
export interface DateRange {
  checkIn: string // 'YYYY-MM-DD'
  checkOut: string // 'YYYY-MM-DD'
}

/** Mock data only. Reservations never leave the server. */
export interface Reservation extends DateRange {
  id: string
  siteId: string
}

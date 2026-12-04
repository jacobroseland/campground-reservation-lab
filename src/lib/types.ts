export type SiteType = 'tent' | 'rv'

export interface Site {
  id: string
  name: string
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

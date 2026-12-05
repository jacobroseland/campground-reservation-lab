/**
 * The campground's own clock. A reservation date is a calendar day at the
 * campground, so "tonight" is the night that begins on today's date *there*,
 * for every visitor, wherever they are and wherever the server runs (an AWS
 * Lambda runs in UTC). Only the server asks for it, so the page never depends
 * on the browser's clock or zone.
 *
 * Fictional campground, Central Time. Change this one line to move it.
 */
export const CAMPGROUND_TIME_ZONE = 'America/Chicago'

/** Short label for pages, e.g. "Central Time". */
export const CAMPGROUND_TIME_ZONE_LABEL = 'Central Time'

const dateParts = new Intl.DateTimeFormat('en-US', {
  timeZone: CAMPGROUND_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

/** The campground's calendar date ('YYYY-MM-DD') at the instant `now`. */
export function todayAtCampground(now: Date): string {
  const parts = Object.fromEntries(
    dateParts.formatToParts(now).map((part) => [part.type, part.value]),
  )
  return `${parts.year}-${parts.month}-${parts.day}`
}

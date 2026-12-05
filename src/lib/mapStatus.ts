import type { SiteFilters, UnmetFilter } from './filters'
import { formatCalendarDate } from './format'
import { plural } from './messages'
import type { SiteMapStatus } from './siteSearch'
import type { TonightInfo } from './tonight'
import type { DateRange, Site } from './types'

/**
 * What a map marker, its preview and its list entry say about a campsite.
 *
 * "Doesn't match your filters" and "Booked for your dates" are different
 * reasons with different fixes (change the filters, or change the dates), so
 * they are separate lines with separate wording. A site can have both. Every
 * line is words first: the icons and dimming only repeat it.
 */
export type StatusKind =
  'filters' | 'booked' | 'available' | 'tonight-available' | 'tonight-booked'

export interface StatusLine {
  kind: StatusKind
  text: string
}

const UNMET_TEXT: Record<UnmetFilter, (filters: SiteFilters) => string> = {
  type: (f) => (f.type === 'rv' ? 'RV sites only' : 'tent sites only'),
  guests: (f) => `sleeps at least ${f.minGuests}`,
  hookups: () => 'hookups only',
}

/** "tent sites only, sleeps at least 6": which of the filters this site fails. */
export function describeUnmet(
  unmet: readonly UnmetFilter[],
  filters: SiteFilters,
): string {
  return unmet.map((name) => UNMET_TEXT[name](filters)).join(', ')
}

function describeRange(range: DateRange): string {
  return `${formatCalendarDate(range.checkIn)} to ${formatCalendarDate(range.checkOut)}`
}

interface StatusContext {
  /** The valid searched stay, if any. */
  range?: DateRange
  /** The valid filters, if any. */
  filters?: SiteFilters
  /** Tonight's statuses; present only when no dates were searched. */
  tonight?: TonightInfo
}

/**
 * The status lines for one site, most important first. Never empty: with no
 * search at all, a site still has its status for tonight.
 */
export function statusLines(
  siteId: string,
  status: SiteMapStatus,
  { range, filters = {}, tonight }: StatusContext,
): StatusLine[] {
  const lines: StatusLine[] = []
  if (status.unmet.length > 0) {
    lines.push({
      kind: 'filters',
      text: `Doesn’t match your filters: ${describeUnmet(status.unmet, filters)}.`,
    })
  }
  if (range) {
    if (status.bookedForDates) {
      lines.push({
        kind: 'booked',
        text: `Booked for your dates (${describeRange(range)}).`,
      })
    } else if (status.unmet.length === 0) {
      lines.push({ kind: 'available', text: 'Available for your dates.' })
    }
  } else if (tonight) {
    const booked = tonight.statuses[siteId] === 'booked'
    lines.push({
      kind: booked ? 'tonight-booked' : 'tonight-available',
      text: booked ? 'Booked tonight.' : 'Available tonight.',
    })
  }
  return lines
}

/** Matches the filters and (when dates were searched) is free for them. */
export function isMapMatch(status: SiteMapStatus): boolean {
  return status.unmet.length === 0 && !status.bookedForDates
}

/** The marker's accessible name: site, type, then the same words as the lines. */
export function markerLabel(
  name: string,
  type: 'tent' | 'rv',
  lines: readonly StatusLine[],
): string {
  // Each status line already ends with a full stop.
  const head = `${name}. ${type === 'rv' ? 'RV site' : 'Tent site'}.`
  return [head, ...lines.map((line) => line.text)].join(' ')
}

/** One-line summary of the whole map, announced when a search changes it. */
export function summarizeMap(
  statuses: readonly SiteMapStatus[],
  search: { hasDates: boolean; hasFilters: boolean },
): string {
  const total = statuses.length
  if (!search.hasDates && !search.hasFilters) {
    return `Showing all ${plural(total, 'campsite')}.`
  }
  const matches = statuses.filter(isMapMatch).length
  const condition =
    search.hasDates && search.hasFilters
      ? 'are available for your dates and match your filters'
      : search.hasDates
        ? 'are available for your dates'
        : 'match your filters'
  const tail =
    matches < total ? ' The others are dimmed on the map, with the reason.' : ''
  return `${matches} of ${plural(total, 'campsite')} ${condition}.${tail}`
}

/**
 * The facts worth comparing at a glance: type, how many it sleeps, and hookups
 * when the site has them. (A site without hookups says nothing about them
 * here; the campsite page has the full details.)
 */
export function siteFacts(site: Site): string[] {
  return [
    site.type === 'rv' ? 'RV site' : 'Tent site',
    `Sleeps ${site.maxOccupancy}`,
    ...(site.hasHookups ? ['Hookups'] : []),
  ]
}

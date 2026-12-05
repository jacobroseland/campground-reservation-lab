import { CAMPGROUND_TIME_ZONE_LABEL } from '../lib/campground'
import type { SiteFilters } from '../lib/filters'
import { formatCalendarDate } from '../lib/format'
import type { TonightInfo } from '../lib/tonight'
import type { DateRange, Site } from '../lib/types'
import { SiteGrid } from './SiteGrid'
import styles from './SearchResults.module.css'

interface SearchResultsProps {
  /** One-line summary, announced by screen readers when it changes. */
  status: string
  sites: Site[]
  /** Tonight's status per site; present only when no dates were searched. */
  tonight?: TonightInfo
  /** The valid searched stay, if any. Cards use it for the estimated subtotal. */
  range?: DateRange
  /** The valid active filters; cards carry them to their detail pages. */
  filters?: SiteFilters
  /** What to try when nothing matched. Shown only when there are no sites. */
  emptyHint?: string
}

export function SearchResults({
  status,
  sites,
  tonight,
  range,
  filters,
  emptyHint,
}: SearchResultsProps) {
  return (
    <>
      {/* Always rendered, never keyed or conditional: the same element has to
          stay in the page so a screen reader announces its text changing. */}
      <p role="status" className={styles.status}>
        {status}
      </p>
      {sites.length === 0 && emptyHint && <p>{emptyHint}</p>}
      {sites.length > 0 && tonight && (
        <p className={styles.note}>
          Showing each site&rsquo;s status for tonight,{' '}
          {formatCalendarDate(tonight.date)} ({CAMPGROUND_TIME_ZONE_LABEL}).
          Choose check-in and check-out dates to check your full stay.
        </p>
      )}
      {sites.length > 0 && (
        <SiteGrid
          sites={sites}
          tonight={tonight}
          range={range}
          filters={filters}
        />
      )}
    </>
  )
}

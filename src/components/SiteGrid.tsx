import type { SiteFilters } from '../lib/filters'
import type { TonightInfo } from '../lib/tonight'
import type { DateRange, Site } from '../lib/types'
import { SiteCard } from './SiteCard'
import styles from './SiteGrid.module.css'

/** A responsive grid of campsite cards. Shared by the listing and the homepage. */
export function SiteGrid({
  sites,
  range,
  filters,
  tonight,
}: {
  sites: Site[]
  range?: DateRange
  filters?: SiteFilters
  /** Tonight's status per site; present only when no dates were searched. */
  tonight?: TonightInfo
}) {
  return (
    <ul className={styles.list}>
      {sites.map((site) => (
        <li key={site.id}>
          <SiteCard
            site={site}
            range={range}
            filters={filters}
            tonight={tonight?.statuses[site.id]}
          />
        </li>
      ))}
    </ul>
  )
}

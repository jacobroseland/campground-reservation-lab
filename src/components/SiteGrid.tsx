import type { DateRange, Site } from '../lib/types'
import { SiteCard } from './SiteCard'
import styles from './SiteGrid.module.css'

/** A responsive grid of campsite cards. Shared by the listing and the homepage. */
export function SiteGrid({
  sites,
  range,
  showDescriptions,
}: {
  sites: Site[]
  range?: DateRange
  showDescriptions?: boolean
}) {
  return (
    <ul className={styles.list}>
      {sites.map((site) => (
        <li key={site.id}>
          <SiteCard
            site={site}
            range={range}
            showDescription={showDescriptions}
          />
        </li>
      ))}
    </ul>
  )
}

import { Link } from '@tanstack/react-router'
import type { MapMarker } from '../lib/campMap'
import type { SiteSearchParams } from '../lib/filters'
import { formatPrice } from '../lib/format'
import type { StatusLine } from '../lib/mapStatus'
import type { SiteMapStatus } from '../lib/siteSearch'
import type { Site } from '../lib/types'
import styles from './MapSiteList.module.css'
import { MapStatus } from './MapStatus'

export interface MapEntry {
  marker: MapMarker
  site: Site
  status: SiteMapStatus
  lines: StatusLine[]
}

/**
 * Every campsite as a numbered, linked list: the full alternative to the map.
 * It works without JavaScript, never depends on panning or hovering, and says
 * the same status words as the markers and the preview.
 */
export function MapSiteList({
  id,
  entries,
  linkSearch,
}: {
  id: string
  entries: readonly MapEntry[]
  linkSearch: SiteSearchParams
}) {
  return (
    <section aria-labelledby={`${id}-heading`} id={id}>
      <h2 id={`${id}-heading`} className={styles.heading}>
        All campsites
      </h2>
      <ol className={styles.list}>
        {entries.map(({ marker, site, lines }) => (
          <li key={site.slug} className={styles.item}>
            <span
              className={`${styles.badge} ${marker.kind === 'rv' ? styles.rv : styles.tent}`}
              aria-hidden="true"
            >
              {marker.number}
            </span>
            <div className={styles.body}>
              <h3 className={styles.name}>
                <Link
                  to="/sites/$slug"
                  params={{ slug: site.slug }}
                  search={linkSearch}
                >
                  {site.name}
                </Link>
              </h3>
              <p className={styles.meta}>
                {site.type === 'rv' ? 'RV site' : 'Tent site'}
                <span aria-hidden="true"> · </span>
                <span className={styles.visuallyHidden}>, </span>
                sleeps {site.maxOccupancy}
                <span aria-hidden="true"> · </span>
                <span className={styles.visuallyHidden}>, </span>
                {formatPrice(site.nightlyPriceCents)} per night
              </p>
              <MapStatus lines={lines} />
            </div>
          </li>
        ))}
      </ol>
    </section>
  )
}

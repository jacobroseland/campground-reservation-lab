import { Link } from '@tanstack/react-router'
import type { TonightInfo } from '../lib/tonight'
import type { Site } from '../lib/types'
import styles from './FeaturedSites.module.css'
import { SiteGrid } from './SiteGrid'

export function FeaturedSites({
  sites,
  tonight,
}: {
  sites: Site[]
  tonight?: TonightInfo
}) {
  if (sites.length === 0) return null
  return (
    <section aria-labelledby="featured-heading" className={styles.section}>
      <div className="container">
        <h2 id="featured-heading" className={styles.heading}>
          Find your kind of campsite
        </h2>
        <p className={styles.intro}>
          From simple tent sites to RV sites with hookups, there is a spot for
          every kind of getaway.
        </p>
        <SiteGrid sites={sites} tonight={tonight} />
        <p className={styles.more}>
          <Link to="/sites" className={styles.button}>
            Compare all campsites
          </Link>
        </p>
      </div>
    </section>
  )
}

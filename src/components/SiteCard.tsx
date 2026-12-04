import { formatPrice } from '../lib/format'
import type { Site } from '../lib/types'
import styles from './SiteCard.module.css'

export function SiteCard({ site }: { site: Site }) {
  return (
    <article className={styles.card}>
      <h2 className={styles.name}>{site.name}</h2>
      <p className={styles.type}>
        {site.type === 'rv' ? 'RV site' : 'Tent site'}
      </p>
      <dl className={styles.details}>
        <div>
          <dt>Sleeps</dt>
          <dd>{site.maxOccupancy}</dd>
        </div>
        <div>
          <dt>Hookups</dt>
          <dd>{site.hasHookups ? 'Yes' : 'No'}</dd>
        </div>
        <div>
          <dt>Price</dt>
          <dd>{formatPrice(site.nightlyPriceCents)} per night</dd>
        </div>
      </dl>
    </article>
  )
}

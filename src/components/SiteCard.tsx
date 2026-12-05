import { Link } from '@tanstack/react-router'
import { filtersToSearch, type SiteFilters } from '../lib/filters'
import { formatPrice } from '../lib/format'
import { getSiteImage } from '../lib/siteImages'
import type { TonightStatus } from '../lib/tonight'
import type { DateRange, Site } from '../lib/types'
import styles from './SiteCard.module.css'
import { StayEstimate } from './StayEstimate'
import { TonightPill } from './TonightPill'

interface SiteCardProps {
  site: Site
  /** The searched stay. When present, the card shows an estimated subtotal
      and its link carries the dates to the detail page. */
  range?: DateRange
  /** The active filters. Like the dates, the card's link carries them, so
      "Back to campsites" can restore the search. */
  filters?: SiteFilters
  /** Tonight's status, shown as a pill. Only given when no dates were searched. */
  tonight?: TonightStatus
}

export function SiteCard({ site, range, filters, tonight }: SiteCardProps) {
  const image = getSiteImage(site.slug)

  return (
    <article className={styles.card}>
      {image && (
        // Decorative: the site name right below says what this is, and the
        // scenery isn't a statement of fact. Detail pages use the full alt text.
        <img
          className={styles.image}
          src={image.src}
          srcSet={image.srcSet}
          sizes="(min-width: 48rem) 18rem, calc(100vw - 2rem)"
          width={image.width}
          height={image.height}
          alt=""
          loading="lazy"
          decoding="async"
          style={{ objectPosition: image.objectPosition }}
        />
      )}
      <div className={styles.body}>
        <h2 className={styles.name}>
          {/* One link per card, named by the site name. Its ::after stretches
              over the whole card, so the entire card is clickable. */}
          <Link
            to="/sites/$slug"
            params={{ slug: site.slug }}
            search={{
              checkIn: range?.checkIn,
              checkOut: range?.checkOut,
              ...(filters ? filtersToSearch(filters) : {}),
            }}
            className={styles.link}
          >
            {site.name}
          </Link>
        </h2>
        <p className={styles.type}>
          {site.type === 'rv' ? 'RV site' : 'Tent site'}
        </p>
        {tonight && (
          <div className={styles.tonight}>
            <TonightPill status={tonight} />
          </div>
        )}
        <p className={styles.description}>{site.description}</p>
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
        {/* Pinned to the bottom so the subtotal and the cue line up across the
            cards of a row, whatever the length of the descriptions above. */}
        <div className={styles.footer}>
          {range && (
            <div className={styles.estimate}>
              <StayEstimate
                nightlyPriceCents={site.nightlyPriceCents}
                range={range}
              />
            </div>
          )}
          {/* Visual cue only: the card's one link (the site name) already says
              where it goes, so this is hidden from screen readers. */}
          <p className={styles.cue} aria-hidden="true">
            View details <span className={styles.arrow}>&rarr;</span>
          </p>
        </div>
      </div>
    </article>
  )
}

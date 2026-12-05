import { Link } from '@tanstack/react-router'
import { CAMPGROUND_TIME_ZONE_LABEL } from '../lib/campground'
import { countNights, type DateSearchState } from '../lib/dates'
import type { SiteSearchParams } from '../lib/filters'
import { formatCalendarDate, formatPrice } from '../lib/format'
import { plural } from '../lib/messages'
import { getSiteImage } from '../lib/siteImages'
import type { TonightInfo } from '../lib/tonight'
import type { Site } from '../lib/types'
import { DateRangeForm } from './DateRangeForm'
import styles from './SiteDetail.module.css'
import { StayEstimate } from './StayEstimate'
import { TonightPill } from './TonightPill'

interface SiteDetailProps {
  site: Site
  /** Whether the site is free for the searched dates; null when none were searched. */
  available: boolean | null
  /** Tonight's status for this site; present only when no dates were searched. */
  tonight: TonightInfo | null
  /** The URL's raw values, dates and filters, so the form and the links keep
      what was typed and "Back to campsites" restores the search. */
  search: SiteSearchParams
  dates: DateSearchState
  onSearch: (values: SiteSearchParams) => void
}

export function SiteDetail({
  site,
  available,
  tonight,
  search,
  dates,
  onSearch,
}: SiteDetailProps) {
  const image = getSiteImage(site.slug)

  return (
    <article>
      <p className={styles.back}>
        <Link to="/sites" search={search}>
          <span aria-hidden="true">&larr; </span>Back to campsites
        </Link>
      </p>
      <h1>{site.name}</h1>
      <p className={styles.type}>
        {site.type === 'rv' ? 'RV site' : 'Tent site'}
      </p>
      {/* Tonight's status belongs to the site, so it sits with the name and
          type at the top, not down by the form where the title can be offscreen.
          It is static text, not a live region: only the date-specific message
          by the form is announced when the dates change. */}
      {tonight && dates.status === 'none' && (
        <div className={styles.tonight}>
          <TonightPill status={tonight.statuses[site.id]} />
          <p className={styles.tonightDate}>
            {formatCalendarDate(tonight.date)} ({CAMPGROUND_TIME_ZONE_LABEL})
          </p>
        </div>
      )}

      {image && (
        <figure className={styles.figure}>
          <img
            className={styles.image}
            src={image.src}
            srcSet={image.srcSet}
            sizes="(min-width: 76rem) 72rem, 100vw"
            width={image.width}
            height={image.height}
            alt={image.alt}
            // The main image of the page: load it first.
            fetchPriority="high"
            style={{ objectPosition: image.objectPosition }}
          />
          <figcaption className={styles.caption}>
            Illustration, not a photograph.
          </figcaption>
        </figure>
      )}

      <div className={styles.columns}>
        <section aria-labelledby="about-heading">
          <h2 id="about-heading">About this site</h2>
          <p className={styles.description}>{site.description}</p>
          <dl className={styles.facts}>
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
        </section>

        <section aria-labelledby="availability-heading">
          <h2 id="availability-heading">Availability</h2>
          <DateRangeForm
            checkIn={search.checkIn}
            checkOut={search.checkOut}
            problems={dates.status === 'invalid' ? dates.problems : []}
            action={`/sites/${site.slug}`}
            // This form only edits dates; the filters ride along unseen so a
            // no-JavaScript submit doesn't lose them.
            preserved={search}
            onSearch={onSearch}
          />
          {/* Always rendered so a screen reader announces its text changing. */}
          <p role="status" className={styles.status}>
            {availabilityMessage(dates, available, tonight)}
          </p>
          {dates.status === 'valid' && available && (
            <div className={styles.estimate}>
              <StayEstimate
                nightlyPriceCents={site.nightlyPriceCents}
                range={dates.range}
              />
            </div>
          )}
          {dates.status === 'valid' && available === false && (
            <p>
              <Link to="/sites" search={search}>
                See campsites available for these dates
              </Link>
            </p>
          )}
        </section>
      </div>
    </article>
  )
}

function availabilityMessage(
  dates: DateSearchState,
  available: boolean | null,
  tonight: TonightInfo | null,
): string {
  if (dates.status === 'none') {
    return tonight
      ? 'Choose dates to check your full stay.'
      : 'Choose dates to check availability.'
  }
  if (dates.status === 'invalid') return 'Fix the dates to check availability.'
  const { checkIn, checkOut } = dates.range
  const stay = `from ${checkIn} to ${checkOut} (${plural(countNights(dates.range), 'night')})`
  return available ? `Available ${stay}.` : `Not available ${stay}.`
}

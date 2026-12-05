import { Link, useNavigate } from '@tanstack/react-router'
import { DateRangeForm } from './DateRangeForm'
import { FilterFields } from './FilterFields'
import styles from './HomeHero.module.css'
import { Treeline } from './Treeline'

/**
 * The homepage hero. The background is a placeholder gradient and treeline
 * until the separate hero illustration is ready; text sits on the dark part.
 */
export function HomeHero() {
  const navigate = useNavigate()
  return (
    <>
      <section aria-labelledby="hero-heading" className={styles.hero}>
        <Treeline className={styles.treeline} />
        <div className={`container ${styles.content}`}>
          <p className={styles.eyebrow}>Pinecrest Hollow</p>
          <h1 id="hero-heading" className={styles.title}>
            Find your place in the pines
          </h1>
          <p className={styles.lead}>
            A peaceful campground in the forest, with a river to fish and trails
            to hike.
          </p>
          <Link to="/sites" className={styles.button}>
            Explore campsites
          </Link>
        </div>
      </section>
      <div className={`container ${styles.search}`}>
        <div className={styles.searchCard}>
          {/* A plain GET form to /sites: it works without JavaScript, and the
              dates and filters travel in the query string. Invalid values are
              explained on the results page. */}
          <DateRangeForm
            checkIn={undefined}
            checkOut={undefined}
            problems={[]}
            filters={
              <FilterFields
                type={undefined}
                guests={undefined}
                hookups={undefined}
                problems={[]}
              />
            }
            onSearch={(search) => navigate({ to: '/sites', search })}
          />
        </div>
      </div>
    </>
  )
}

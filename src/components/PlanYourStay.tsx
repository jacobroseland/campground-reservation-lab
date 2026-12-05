import { Link } from '@tanstack/react-router'
import styles from './PlanYourStay.module.css'

export function PlanYourStay() {
  return (
    <section
      id="plan-your-stay"
      aria-labelledby="plan-heading"
      className={styles.section}
    >
      <div className={`container ${styles.inner}`}>
        <h2 id="plan-heading" className={styles.heading}>
          Plan your Pinecrest Hollow getaway
        </h2>
        <p className={styles.text}>
          Choose your dates, see which campsites are free, and picture yourself
          among the pines.
        </p>
        <Link to="/sites" className={styles.button}>
          Explore campsites
        </Link>
      </div>
    </section>
  )
}

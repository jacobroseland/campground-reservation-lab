import { Link } from '@tanstack/react-router'
import { PineMark } from './PineMark'
import styles from './SiteHeader.module.css'

export function SiteHeader() {
  return (
    <header className={styles.header}>
      <div className={styles.inner}>
        <Link to="/" className={styles.brand}>
          <PineMark className={styles.mark} />
          <span className={styles.brandText}>
            <span className={styles.name}>Pinecrest Hollow</span>
            <span className={styles.tagline}>Campground</span>
          </span>
        </Link>
        <nav aria-label="Main" className={styles.nav}>
          <ul className={styles.list}>
            <li>
              {/* TanStack Router sets aria-current="page" on the active link. */}
              <Link to="/sites" className={styles.link}>
                Campsites
              </Link>
            </li>
            {/* Plain anchors to homepage sections: a hash link must not be
                marked as "the current page", and these work from any page. */}
            <li>
              <a href="/#activities" className={styles.link}>
                Activities
              </a>
            </li>
            <li>
              <a href="/#plan-your-stay" className={styles.link}>
                Plan Your Stay
              </a>
            </li>
          </ul>
        </nav>
      </div>
    </header>
  )
}

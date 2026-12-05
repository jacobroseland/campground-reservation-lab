import { Link } from '@tanstack/react-router'
import { campMarkers, getMapImage, markerPercent } from '../lib/campMap'
import styles from './ExploreMap.module.css'

/**
 * Homepage preview of the campground map: the picture, small non-interactive
 * dots where the campsites are, and one link to the real map. The picture is
 * decorative here (the heading and link say what it is); the map page has the
 * full description and the accessible markers and list.
 */
export function ExploreMap() {
  const image = getMapImage()
  return (
    <section aria-labelledby="map-heading" className={styles.section}>
      <div className={`container ${styles.inner}`}>
        <div className={styles.text}>
          <h2 id="map-heading" className={styles.heading}>
            Explore the grounds
          </h2>
          <p>
            See where each campsite sits among the pines, from tent clearings to
            RV pads, then open the map to preview a site and check your dates.
          </p>
          <p className={styles.note}>
            An illustrated concept map, not a survey.
          </p>
          <Link to="/map" className={styles.button}>
            Explore the map
          </Link>
        </div>
        <div className={styles.preview} aria-hidden="true">
          <img
            className={styles.image}
            src={image.src}
            srcSet={image.srcSet}
            sizes="(min-width: 48rem) 36rem, calc(100vw - 2rem)"
            width={image.width}
            height={image.height}
            alt=""
            loading="lazy"
            decoding="async"
          />
          {campMarkers.map((marker) => (
            <span
              key={marker.slug}
              className={`${styles.dot} ${marker.kind === 'rv' ? styles.rv : styles.tent}`}
              style={markerPercent(marker)}
            />
          ))}
        </div>
      </div>
    </section>
  )
}

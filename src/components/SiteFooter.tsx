import styles from './SiteFooter.module.css'

export function SiteFooter() {
  return (
    <footer className={styles.footer}>
      <div className={styles.inner}>
        <p className={styles.name}>Pinecrest Hollow</p>
        <p className={styles.note}>
          Pinecrest Hollow is a fictional campground made for a learning
          project. Campground imagery is AI-generated illustration, not
          photography, and its scenery is not a promise of features at any
          campsite. Details on each campsite come from its listed facts.
        </p>
      </div>
    </footer>
  )
}

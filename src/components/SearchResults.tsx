import type { Site } from '../lib/types'
import { SiteCard } from './SiteCard'
import styles from './SearchResults.module.css'

interface SearchResultsProps {
  /** One-line summary, announced by screen readers when it changes. */
  status: string
  sites: Site[]
}

export function SearchResults({ status, sites }: SearchResultsProps) {
  return (
    <>
      {/* Always rendered, never keyed or conditional: the same element has to
          stay in the page so a screen reader announces its text changing. */}
      <p role="status" className={styles.status}>
        {status}
      </p>
      {sites.length > 0 && (
        <ul className={styles.list}>
          {sites.map((site) => (
            <li key={site.id}>
              <SiteCard site={site} />
            </li>
          ))}
        </ul>
      )}
    </>
  )
}

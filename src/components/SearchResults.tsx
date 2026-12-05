import type { DateRange, Site } from '../lib/types'
import { SiteGrid } from './SiteGrid'
import styles from './SearchResults.module.css'

interface SearchResultsProps {
  /** One-line summary, announced by screen readers when it changes. */
  status: string
  sites: Site[]
  /** The valid searched stay, if any. Cards use it for the estimated subtotal. */
  range?: DateRange
}

export function SearchResults({ status, sites, range }: SearchResultsProps) {
  return (
    <>
      {/* Always rendered, never keyed or conditional: the same element has to
          stay in the page so a screen reader announces its text changing. */}
      <p role="status" className={styles.status}>
        {status}
      </p>
      {sites.length > 0 && <SiteGrid sites={sites} range={range} />}
    </>
  )
}

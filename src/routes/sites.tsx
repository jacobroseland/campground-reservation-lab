import { createFileRoute, Link } from '@tanstack/react-router'
import { DateRangeForm } from '../components/DateRangeForm'
import { FilterFields } from '../components/FilterFields'
import { SearchResults } from '../components/SearchResults'
import { evaluateDateSearch, type DateSearchState } from '../lib/dates'
import {
  evaluateFilters,
  filtersToSearch,
  hasFilterParams,
  normalizeSiteSearch,
  type FilterState,
} from '../lib/filters'
import { summarizeSearch } from '../lib/messages'
import { searchForLinks, validPartsOf } from '../lib/searchLinks'
import styles from './sites.module.css'
import { searchSites, type SearchResult } from '../server/sites.functions'

export const Route = createFileRoute('/sites')({
  // 1. URL -> typed values. Never throws, so a bad URL can't cause an error page.
  validateSearch: normalizeSiteSearch,

  // 2. Search params are deliberately not passed to loaders. Name the values
  //    the loader depends on; when they change, the loader runs again.
  loaderDeps: ({ search }) => ({
    checkIn: search.checkIn,
    checkOut: search.checkOut,
    type: search.type,
    guests: search.guests,
    hookups: search.hookups,
  }),

  // 3. Runs before the page renders: on the server for the first request (so
  //    the HTML arrives with results), in the browser for later navigations.
  //    An invalid search never reaches the server function.
  loader: async ({ deps }): Promise<SearchResult> => {
    const state = evaluateDateSearch(deps.checkIn, deps.checkOut)
    const filters = evaluateFilters(deps)
    if (state.status === 'invalid' || filters.status === 'invalid') {
      return { sites: [] }
    }
    return searchSites({
      data: {
        ...(state.status === 'valid' ? state.range : {}),
        ...(filters.status === 'valid' ? filtersToSearch(filters.filters) : {}),
      },
    })
  },

  head: () => ({ meta: [{ title: 'Campsites | Pinecrest Hollow' }] }),
  component: SitesPage,
})

function SitesPage() {
  const search = Route.useSearch()
  const { checkIn, checkOut, type, guests, hookups } = search
  const { sites, tonight } = Route.useLoaderData()
  const navigate = Route.useNavigate()
  const state = evaluateDateSearch(checkIn, checkOut)
  const filters = evaluateFilters(search)
  const hasDates = checkIn !== undefined || checkOut !== undefined
  const hasFilters = hasFilterParams(search)

  return (
    <div className="container">
      <h1>Campsites</h1>
      <DateRangeForm
        checkIn={checkIn}
        checkOut={checkOut}
        problems={state.status === 'invalid' ? state.problems : []}
        filters={
          <FilterFields
            type={type}
            guests={guests}
            hookups={hookups}
            problems={filters.status === 'invalid' ? filters.problems : []}
          />
        }
        // Filters are part of this form, so a submit replaces the whole search.
        onSearch={(values) => navigate({ search: values })}
      />
      {(hasDates || hasFilters) && (
        <p className={styles.clear}>
          {/* Only "active" on an exact match including the search; otherwise the
              router adds aria-current="page", which misdescribes this action. */}
          {hasDates && (
            <Link
              to="/sites"
              search={{ type, guests, hookups }}
              activeOptions={{ exact: true, includeSearch: true }}
            >
              Clear dates
            </Link>
          )}
          {hasFilters && (
            <Link
              to="/sites"
              search={{ checkIn, checkOut }}
              activeOptions={{ exact: true, includeSearch: true }}
            >
              Clear filters
            </Link>
          )}
        </p>
      )}
      <p className={styles.viewMap}>
        {/* The map with this exact search: valid dates and filters only. */}
        <Link to="/map" search={searchForLinks(validPartsOf(search))}>
          View map<span aria-hidden="true"> &rarr;</span>
        </Link>
      </p>
      <SearchResults
        status={summarizeSearch(state, sites.length, filters)}
        sites={sites}
        tonight={tonight}
        range={state.status === 'valid' ? state.range : undefined}
        filters={filters.status === 'valid' ? filters.filters : undefined}
        emptyHint={emptyHint(state, filters)}
      />
    </div>
  )
}

/** What to try when a valid search found nothing; nothing to say if it was invalid. */
function emptyHint(dates: DateSearchState, filters: FilterState): string {
  if (dates.status === 'invalid' || filters.status === 'invalid') return ''
  const withDates = dates.status === 'valid'
  const withFilters = filters.status === 'valid'
  if (withDates && withFilters) {
    return 'Try different dates or clear some filters.'
  }
  if (withFilters) return 'Try clearing some filters.'
  if (withDates) return 'Try different dates.'
  return ''
}

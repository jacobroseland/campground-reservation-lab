import { createFileRoute, Link } from '@tanstack/react-router'
import { DateRangeForm } from '../components/DateRangeForm'
import { SearchResults } from '../components/SearchResults'
import { evaluateDateSearch, normalizeDateSearch } from '../lib/dates'
import { summarizeSearch } from '../lib/messages'
import type { Site } from '../lib/types'
import { searchSites } from '../server/sites.functions'

export const Route = createFileRoute('/sites')({
  // 1. URL -> typed values. Never throws, so a bad URL can't cause an error page.
  validateSearch: normalizeDateSearch,

  // 2. Search params are deliberately not passed to loaders. Name the values
  //    the loader depends on; when they change, the loader runs again.
  loaderDeps: ({ search }) => ({
    checkIn: search.checkIn,
    checkOut: search.checkOut,
  }),

  // 3. Runs before the page renders: on the server for the first request (so
  //    the HTML arrives with results), in the browser for later navigations.
  //    An invalid search never reaches the server function.
  loader: async ({ deps }): Promise<Site[]> => {
    const state = evaluateDateSearch(deps.checkIn, deps.checkOut)
    if (state.status === 'invalid') return []
    return searchSites({ data: state.status === 'valid' ? state.range : {} })
  },

  head: () => ({ meta: [{ title: 'Campsites | Pinecrest Hollow' }] }),
  component: SitesPage,
})

function SitesPage() {
  const { checkIn, checkOut } = Route.useSearch()
  const sites = Route.useLoaderData()
  const navigate = Route.useNavigate()
  const state = evaluateDateSearch(checkIn, checkOut)

  return (
    <div className="container">
      <h1>Campsites</h1>
      <DateRangeForm
        checkIn={checkIn}
        checkOut={checkOut}
        problems={state.status === 'invalid' ? state.problems : []}
        onSearch={(search) => navigate({ search })}
      />
      {(checkIn !== undefined || checkOut !== undefined) && (
        <p>
          {/* Only "active" on an exact match including the search; otherwise the
              router adds aria-current="page", which misdescribes this action. */}
          <Link
            to="/sites"
            activeOptions={{ exact: true, includeSearch: true }}
          >
            Clear dates
          </Link>
        </p>
      )}
      <SearchResults
        status={summarizeSearch(state, sites.length)}
        sites={sites}
        range={state.status === 'valid' ? state.range : undefined}
      />
    </div>
  )
}

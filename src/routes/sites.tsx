import { createFileRoute } from '@tanstack/react-router'
import {
  countNights,
  evaluateDateSearch,
  normalizeDateSearch,
} from '../lib/dates'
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

const formatPrice = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
})

function plural(count: number, word: string) {
  return `${count} ${word}${count === 1 ? '' : 's'}`
}

// Unstyled first pass: Step 4 replaces this with SiteCard, the date form and
// real messages. The problem codes are shown as-is for now.
function SitesPage() {
  const { checkIn, checkOut } = Route.useSearch()
  const sites = Route.useLoaderData()
  const state = evaluateDateSearch(checkIn, checkOut)

  let status: string
  if (state.status === 'invalid') {
    status = 'Fix the dates to search availability.'
  } else if (state.status === 'valid') {
    const nights = plural(countNights(state.range), 'night')
    status =
      sites.length === 0
        ? `No sites available from ${state.range.checkIn} to ${state.range.checkOut} (${nights}).`
        : `${plural(sites.length, 'site')} available from ${state.range.checkIn} to ${state.range.checkOut} (${nights}).`
  } else {
    status = `${plural(sites.length, 'site')}.`
  }

  return (
    <>
      <h1>Campsites</h1>
      {/* Always rendered, so screen readers announce changes to its text. */}
      <p role="status">{status}</p>
      {state.status === 'invalid' && (
        <ul>
          {state.problems.map((problem) => (
            <li key={`${problem.field}-${problem.code}`}>
              {problem.field}: {problem.code}
            </li>
          ))}
        </ul>
      )}
      <ul>
        {sites.map((site) => (
          <li key={site.id}>
            <h2>{site.name}</h2>
            <p>
              {site.type === 'rv' ? 'RV' : 'Tent'} site, sleeps{' '}
              {site.maxOccupancy}
              {site.hasHookups ? ', hookups' : ''},{' '}
              {formatPrice.format(site.nightlyPriceCents / 100)} per night
            </p>
          </li>
        ))}
      </ul>
    </>
  )
}

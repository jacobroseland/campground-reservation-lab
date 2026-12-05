import {
  createFileRoute,
  Link,
  notFound,
  type ErrorComponentProps,
} from '@tanstack/react-router'
import { SiteDetail } from '../components/SiteDetail'
import { evaluateDateSearch } from '../lib/dates'
import { normalizeSiteSearch } from '../lib/filters'
import { getSite, type SiteLookupResult } from '../server/sites.functions'

// `sites_` (trailing underscore) makes this /sites/$slug without nesting it
// inside the campsite list route, which has no <Outlet /> to render a child.
export const Route = createFileRoute('/sites_/$slug')({
  // Filters are accepted (and kept in the URL) so "Back to campsites" can
  // restore them, but the loader depends on the dates only: a site's own data
  // doesn't change with the filters.
  validateSearch: normalizeSiteSearch,
  loaderDeps: ({ search }) => ({
    checkIn: search.checkIn,
    checkOut: search.checkOut,
  }),
  loader: async ({ params, deps }): Promise<SiteLookupResult> => {
    // Invalid dates are never sent to the server; the page explains them.
    const state = evaluateDateSearch(deps.checkIn, deps.checkOut)
    const result = await getSite({
      data: {
        slug: params.slug,
        ...(state.status === 'valid' ? state.range : {}),
      },
    })
    if (!result.site) throw notFound()
    return result
  },
  head: ({ loaderData }) => ({
    meta: [
      {
        title: loaderData?.site
          ? `${loaderData.site.name} | Pinecrest Hollow`
          : 'Campsite not found | Pinecrest Hollow',
      },
    ],
  }),
  component: SiteDetailPage,
  notFoundComponent: SiteNotFound,
  errorComponent: SiteError,
})

function SiteDetailPage() {
  const { site, available, tonight } = Route.useLoaderData()
  const search = Route.useSearch()
  const navigate = Route.useNavigate()
  const state = evaluateDateSearch(search.checkIn, search.checkOut)

  return (
    <div className="container">
      <SiteDetail
        // `site` is never null here: the loader throws notFound() first.
        site={site!}
        available={available}
        tonight={tonight}
        search={search}
        dates={state}
        onSearch={(dates) =>
          navigate({ search: (prev) => ({ ...prev, ...dates }) })
        }
      />
    </div>
  )
}

function SiteNotFound() {
  const search = Route.useSearch()
  return (
    <div className="container">
      <h1>Campsite not found</h1>
      <p>We couldn&rsquo;t find a campsite at this address.</p>
      <p>
        <Link to="/sites" search={search}>
          Browse all campsites
        </Link>
      </p>
    </div>
  )
}

function SiteError({ error }: ErrorComponentProps) {
  return (
    <div className="container">
      <h1>Something went wrong</h1>
      <p>We couldn&rsquo;t load this campsite. Please try again.</p>
      {import.meta.env.DEV && (
        <pre>{error instanceof Error ? error.message : String(error)}</pre>
      )}
      <p>
        <Link to="/sites">Browse all campsites</Link>
      </p>
    </div>
  )
}

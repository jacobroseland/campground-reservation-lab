import { createFileRoute, Link } from '@tanstack/react-router'
import { CampMap } from '../components/CampMap'
import { DateRangeForm } from '../components/DateRangeForm'
import { FilterFields } from '../components/FilterFields'
import { CAMPGROUND_TIME_ZONE_LABEL } from '../lib/campground'
import { evaluateDateSearch } from '../lib/dates'
import {
  evaluateFilters,
  filtersToSearch,
  normalizeSiteSearch,
} from '../lib/filters'
import { formatCalendarDate } from '../lib/format'
import { summarizeMap } from '../lib/mapStatus'
import { searchForLinks, validPartsOf } from '../lib/searchLinks'
import { searchMap, type MapSearchResult } from '../server/sites.functions'
import styles from './map.module.css'

export const Route = createFileRoute('/map')({
  validateSearch: normalizeSiteSearch,
  loaderDeps: ({ search }) => ({
    checkIn: search.checkIn,
    checkOut: search.checkOut,
    type: search.type,
    guests: search.guests,
    hookups: search.hookups,
  }),
  // Unlike the list, the map always shows every campsite. The valid parts of
  // the search say which ones to dim; invalid parts are reported by the form
  // and simply not applied.
  loader: async ({ deps }): Promise<MapSearchResult> => {
    const { range, filters } = validPartsOf(deps)
    return searchMap({
      data: {
        ...(range ?? {}),
        ...(filters ? filtersToSearch(filters) : {}),
      },
    })
  },
  head: () => ({
    meta: [
      { title: 'Campground map | Pinecrest Hollow' },
      {
        name: 'description',
        content:
          'An illustrated map of the Pinecrest Hollow campsites, with each site’s availability for your dates.',
      },
    ],
  }),
  component: MapPage,
})

function MapPage() {
  const search = Route.useSearch()
  const { sites, statuses, tonight } = Route.useLoaderData()
  const navigate = Route.useNavigate()
  const dates = evaluateDateSearch(search.checkIn, search.checkOut)
  const filters = evaluateFilters(search)
  const { range, filters: validFilters } = validPartsOf(search)
  const linkSearch = searchForLinks({ range, filters: validFilters })
  const statusText = summarizeMap(Object.values(statuses), {
    hasDates: range !== undefined,
    hasFilters: validFilters !== undefined,
  })

  return (
    <div className="container">
      <h1>Campground map</h1>
      <p className={styles.back}>
        {/* The list, with this exact search (valid parts only). */}
        <Link to="/sites" search={linkSearch}>
          <span aria-hidden="true">&larr; </span>Back to the campsite list
        </Link>
      </p>
      <DateRangeForm
        action="/map"
        checkIn={search.checkIn}
        checkOut={search.checkOut}
        problems={dates.status === 'invalid' ? dates.problems : []}
        filters={
          <FilterFields
            type={search.type}
            guests={search.guests}
            hookups={search.hookups}
            problems={filters.status === 'invalid' ? filters.problems : []}
          />
        }
        onSearch={(values) => navigate({ search: values })}
      />
      {/* Always rendered so a screen reader announces it changing. */}
      <p role="status" className={styles.status}>
        {statusText}
      </p>
      {tonight && (
        <p className={styles.note}>
          With no dates chosen, each campsite shows its status for tonight,{' '}
          {formatCalendarDate(tonight.date)} ({CAMPGROUND_TIME_ZONE_LABEL}).
          Choose check-in and check-out dates to check your full stay.
        </p>
      )}
      <CampMap
        sites={sites}
        statuses={statuses}
        tonight={tonight}
        range={range}
        filters={validFilters}
        linkSearch={linkSearch}
      />
    </div>
  )
}

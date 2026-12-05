import { createFileRoute } from '@tanstack/react-router'
import { ActivityHighlights } from '../components/ActivityHighlights'
import { ExploreMap } from '../components/ExploreMap'
import { FeaturedSites } from '../components/FeaturedSites'
import { HomeHero } from '../components/HomeHero'
import { PlanYourStay } from '../components/PlanYourStay'
import { pickFeatured } from '../lib/featured'
import { searchSites } from '../server/sites.functions'

export const Route = createFileRoute('/')({
  // The mock source has no "featured" query, so fetch every site and pick the
  // featured ones by slug. A database version would ask for just these.
  loader: async () => {
    const { sites, tonight } = await searchSites({ data: {} })
    return { featured: pickFeatured(sites), tonight }
  },
  head: () => ({
    meta: [
      { title: 'Pinecrest Hollow | A fictional forest campground' },
      {
        name: 'description',
        content:
          'Pinecrest Hollow is a fictional forest campground with a river, hiking trails and fishing. Search dates and browse campsites.',
      },
    ],
  }),
  component: Home,
})

function Home() {
  const { featured, tonight } = Route.useLoaderData()
  return (
    <>
      <HomeHero />
      <ActivityHighlights />
      <FeaturedSites sites={featured} tonight={tonight} />
      <ExploreMap />
      <PlanYourStay />
    </>
  )
}

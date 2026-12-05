import type { Reservation, Site } from '../lib/types'

/**
 * Stand-in for the database. The `.server.` suffix tells TanStack Start's
 * import protection this module is server-only: a production build fails if
 * client code ends up importing it.
 */

// Slugs are hand-written, lowercase and permanent: they appear in URLs
// (/sites/fern-hollow) and name the image files, so never derive or rename them.
// Descriptions are placeholder copy meant to be revised. Keep them to facts we
// have decided on (type, sleeps, hookups); that is a review habit, not a test.
export const sites: readonly Site[] = [
  {
    id: 'site-01',
    name: 'Fern Hollow',
    slug: 'fern-hollow',
    description:
      'A tent site for up to four campers, a simple and welcoming base for a weekend outdoors.',
    type: 'tent',
    maxOccupancy: 4,
    hasHookups: false,
    nightlyPriceCents: 3200,
  },
  {
    id: 'site-02',
    name: 'Cedar Nook',
    slug: 'cedar-nook',
    description:
      'A small tent site made for two. Pitch up, unwind, and keep things simple.',
    type: 'tent',
    maxOccupancy: 2,
    hasHookups: false,
    nightlyPriceCents: 2800,
  },
  {
    id: 'site-03',
    name: 'Lakeview Point',
    slug: 'lakeview-point',
    description:
      'A tent site for a bigger group, with room to sleep up to six.',
    type: 'tent',
    maxOccupancy: 6,
    hasHookups: false,
    nightlyPriceCents: 4200,
  },
  {
    id: 'site-04',
    name: "Owl's Perch",
    slug: 'owls-perch',
    description:
      'A tent site for up to four campers, ready for an easygoing getaway.',
    type: 'tent',
    maxOccupancy: 4,
    hasHookups: false,
    nightlyPriceCents: 3400,
  },
  {
    id: 'site-05',
    name: 'Pine Ridge',
    slug: 'pine-ridge',
    description: 'An RV site with hookups, sleeping up to six.',
    type: 'rv',
    maxOccupancy: 6,
    hasHookups: true,
    nightlyPriceCents: 5500,
  },
  {
    id: 'site-06',
    name: 'Aspen Bend',
    slug: 'aspen-bend',
    description: 'An RV site with hookups for up to four people.',
    type: 'rv',
    maxOccupancy: 4,
    hasHookups: true,
    nightlyPriceCents: 5200,
  },
  {
    id: 'site-07',
    name: 'Trailhead Pull-Through',
    slug: 'trailhead-pull-through',
    description:
      'An RV site with hookups for up to eight people, suited to larger groups.',
    type: 'rv',
    maxOccupancy: 8,
    hasHookups: true,
    nightlyPriceCents: 6200,
  },
  {
    id: 'site-08',
    name: 'Quiet Hollow',
    slug: 'quiet-hollow',
    description:
      'A tent site for up to three campers, a simple spot for a calm stay.',
    type: 'tent',
    maxOccupancy: 3,
    hasHookups: false,
    nightlyPriceCents: 3000,
  },
]

// Fixed dates (no clock), so tests and the page behave the same every day.
// Ids share a recognizable prefix so a build check can search for them.
export const reservations: readonly Reservation[] = [
  {
    id: 'mock-res-001',
    siteId: 'site-01',
    checkIn: '2027-07-10',
    checkOut: '2027-07-14',
  },
  {
    id: 'mock-res-002',
    siteId: 'site-05',
    checkIn: '2027-07-08',
    checkOut: '2027-07-12',
  },
  {
    id: 'mock-res-003',
    siteId: 'site-05',
    checkIn: '2027-07-14',
    checkOut: '2027-07-18',
  },
  {
    id: 'mock-res-004',
    siteId: 'site-03',
    checkIn: '2027-07-11',
    checkOut: '2027-07-13',
  },
  {
    id: 'mock-res-005',
    siteId: 'site-07',
    checkIn: '2027-07-01',
    checkOut: '2027-08-01',
  },
  {
    id: 'mock-res-006',
    siteId: 'site-02',
    checkIn: '2027-08-01',
    checkOut: '2027-08-05',
  },
]

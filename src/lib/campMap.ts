/**
 * The illustrated campground map: its image files and where each campsite's
 * marker goes.
 *
 * The files live in src/assets/map/ (see the README there for provenance).
 * Positions are pixels in the 1536x1024 source illustration, so they can be
 * checked against the artwork; `markerPercent` turns them into the percentages
 * CSS needs, which keep a marker on the same spot at every map size.
 *
 * Which site sits in which clearing is a fictional layout chosen for this
 * project. It says where a site is drawn, not what is around it: scenery in the
 * picture (tables, fire rings, a dock, a waterfall, trails) is not a promise of
 * any amenity.
 */
import type { SiteType } from './types'

const urls = import.meta.glob<string>('../assets/map/*.webp', {
  eager: true,
  query: '?url',
  import: 'default',
})

export const MAP_WIDTHS = [640, 1200, 1536] as const
export type MapWidth = (typeof MAP_WIDTHS)[number]

/** Size of the source illustration; marker coordinates are in these pixels. */
export const MAP_SOURCE = { width: 1536, height: 1024 } as const

/** The size a phone's scrollable map never goes below, in CSS pixels. */
export const MIN_MAP_WIDTH = 720

/**
 * Describes the picture, not the campsites: the list under the map is the
 * complete, linked alternative. Says "illustration" so it isn't read as a
 * photograph or a statement of fact.
 */
export const MAP_ALT =
  'Illustrated map of the campground: eight clearings among forest, a lake at the top right and a river winding down the left side. The numbered list below the map has every campsite.'

export interface MapMarker {
  /** The number drawn on the marker and in the list. */
  number: number
  slug: string
  /** Matches the site's type: a round marker is a tent site, a square one an RV site. */
  kind: SiteType
  /** Marker centre, in source-image pixels. Beside the tent or RV, never on it. */
  x: number
  y: number
  /**
   * The side of the marker facing away from its tent or RV. A dimmed marker
   * puts its small status badge there, so the badge never covers the artwork.
   */
  away: 'top' | 'bottom' | 'left' | 'right'
}

export const campMarkers: readonly MapMarker[] = [
  {
    number: 1,
    slug: 'fern-hollow',
    kind: 'tent',
    x: 308,
    y: 750,
    away: 'bottom',
  },
  {
    number: 2,
    slug: 'cedar-nook',
    kind: 'tent',
    x: 239,
    y: 268,
    away: 'bottom',
  },
  // Tent clearing beside the lake and dock.
  {
    number: 3,
    slug: 'lakeview-point',
    kind: 'tent',
    x: 964,
    y: 269,
    away: 'bottom',
  },
  {
    number: 4,
    slug: 'owls-perch',
    kind: 'tent',
    x: 1019,
    y: 654,
    away: 'left',
  },
  { number: 5, slug: 'pine-ridge', kind: 'rv', x: 1385, y: 447, away: 'right' },
  // RV pad at the bend of the river.
  { number: 6, slug: 'aspen-bend', kind: 'rv', x: 529, y: 429, away: 'left' },
  {
    number: 7,
    slug: 'trailhead-pull-through',
    kind: 'rv',
    x: 963,
    y: 762,
    away: 'right',
  },
  {
    number: 8,
    slug: 'quiet-hollow',
    kind: 'tent',
    x: 148,
    y: 517,
    away: 'bottom',
  },
]

/** A marker's centre as CSS percentages of the map. */
export function markerPercent(marker: MapMarker) {
  return {
    left: `${(marker.x / MAP_SOURCE.width) * 100}%`,
    top: `${(marker.y / MAP_SOURCE.height) * 100}%`,
  }
}

function urlFor(width: MapWidth): string {
  const url = urls[`../assets/map/camp-map-${width}.webp`]
  if (!url) throw new Error(`Missing map image at ${width}w.`)
  return url
}

/** Everything an <img> needs to show the map. */
export function getMapImage() {
  return {
    alt: MAP_ALT,
    src: urlFor(1200),
    width: MAP_SOURCE.width,
    height: MAP_SOURCE.height,
    srcSet: MAP_WIDTHS.map((w) => `${urlFor(w)} ${w}w`).join(', '),
  }
}

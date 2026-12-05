/**
 * Images for campsites, keyed by site slug.
 *
 * The files live in src/assets/sites/ (see the README there for provenance).
 * Vite turns each imported file into a fingerprinted URL, so browsers can cache
 * it forever and a changed image gets a new URL.
 *
 * `alt` is for detail pages, where the image carries meaning. It starts with
 * "Illustration of" so the scenery isn't mistaken for confirmed amenities, and
 * it describes only what the picture shows: facts come from site data. On cards
 * the image is decorative (the site name sits beside it), so cards pass
 * `alt=""` instead of this text.
 */

const urls = import.meta.glob<string>('../assets/sites/*.webp', {
  eager: true,
  query: '?url',
  import: 'default',
})

export const IMAGE_WIDTHS = [640, 1200] as const
export type ImageWidth = (typeof IMAGE_WIDTHS)[number]

export interface SiteImage {
  /** Short description of the picture, for the `alt` attribute. */
  alt: string
  /** CSS `object-position`: which part stays visible when the image is cropped. */
  objectPosition: string
  /** Pixel size of each file, from the source aspect ratio. */
  sizes: Record<ImageWidth, { width: number; height: number }>
}

const wide = {
  640: { width: 640, height: 361 },
  1200: { width: 1200, height: 676 },
} as const
const standard = {
  640: { width: 640, height: 427 },
  1200: { width: 1200, height: 800 },
} as const

export const siteImages: Record<string, SiteImage> = {
  'aspen-bend': {
    alt: 'Illustration of a travel trailer beside a picnic table among aspen trees, with a creek at the left',
    objectPosition: '62% 55%',
    sizes: wide,
  },
  'cedar-nook': {
    alt: 'Illustration of a canvas tent in a shady forest clearing among tall trees',
    objectPosition: '60% 60%',
    sizes: standard,
  },
  'fern-hollow': {
    alt: 'Illustration of a green dome tent and picnic table in a forest clearing with ferns',
    objectPosition: '62% 60%',
    sizes: wide,
  },
  'lakeview-point': {
    alt: 'Illustration of a dome tent and picnic table in a pine clearing, with a lake and mountains beyond',
    objectPosition: '20% 55%',
    sizes: wide,
  },
  'owls-perch': {
    alt: 'Illustration of a dome tent, picnic table and fire ring in a pine clearing',
    objectPosition: '70% 55%',
    sizes: wide,
  },
  'pine-ridge': {
    alt: 'Illustration of a travel trailer and picnic table on a gravel pad among tall pines',
    objectPosition: '50% 55%',
    sizes: standard,
  },
  'quiet-hollow': {
    alt: 'Illustration of a small green tent in a sunlit forest clearing with a stream beyond',
    objectPosition: '35% 60%',
    sizes: wide,
  },
  'trailhead-pull-through': {
    alt: 'Illustration of a travel trailer on a gravel drive through a pine forest, with a trail sign at the right',
    objectPosition: '40% 55%',
    sizes: wide,
  },
}

function urlFor(slug: string, width: ImageWidth): string {
  const url = urls[`../assets/sites/${slug}-${width}.webp`]
  if (!url) throw new Error(`Missing image file for "${slug}" at ${width}w.`)
  return url
}

/** Everything a page needs to render a campsite image, or undefined for an unknown slug. */
export function getSiteImage(slug: string) {
  const image = Object.hasOwn(siteImages, slug) ? siteImages[slug] : undefined
  if (!image) return undefined
  return {
    alt: image.alt,
    objectPosition: image.objectPosition,
    /** The 1200w file, used as `src` (also the fallback for browsers without srcset). */
    src: urlFor(slug, 1200),
    width: image.sizes[1200].width,
    height: image.sizes[1200].height,
    srcSet: IMAGE_WIDTHS.map((w) => `${urlFor(slug, w)} ${w}w`).join(', '),
  }
}

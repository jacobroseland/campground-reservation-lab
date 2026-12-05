import type { Site } from './types'

/**
 * Campsites shown on the homepage, by slug, in display order. Chosen by hand
 * for a useful mix, not from booking data (there is none yet):
 * - fern-hollow: a family-sized tent site, the simplest and cheapest of the three
 * - lakeview-point: our largest tent site, with a view of the lake
 * - aspen-bend: an RV site with hookups, beside the river
 * Later, staff priorities or booking-based recommendations could replace this.
 */
export const FEATURED_SLUGS = ['fern-hollow', 'lakeview-point', 'aspen-bend']

/** The featured sites that exist in `sites`, in featured order. Missing slugs are skipped. */
export function pickFeatured(
  sites: readonly Site[],
  slugs: readonly string[] = FEATURED_SLUGS,
): Site[] {
  return slugs.flatMap((slug) => sites.find((s) => s.slug === slug) ?? [])
}

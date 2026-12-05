import type { Site } from './types'

/**
 * Campsites shown on the homepage, by slug, in display order: a tent site, a
 * larger tent site and an RV site. An editorial choice, easy to change here.
 */
export const FEATURED_SLUGS = ['fern-hollow', 'lakeview-point', 'aspen-bend']

/** The featured sites that exist in `sites`, in featured order. Missing slugs are skipped. */
export function pickFeatured(
  sites: readonly Site[],
  slugs: readonly string[] = FEATURED_SLUGS,
): Site[] {
  return slugs.flatMap((slug) => sites.find((s) => s.slug === slug) ?? [])
}

import { describe, expect, it } from 'vitest'
import { sites as mockSites } from '../server/mockDb.server'
import { FEATURED_SLUGS, pickFeatured } from './featured'
import type { Site } from './types'

const site = (slug: string): Site => ({
  id: `id-${slug}`,
  slug,
  name: slug,
  description: 'A test site.',
  type: 'tent',
  maxOccupancy: 2,
  hasHookups: false,
  nightlyPriceCents: 1000,
})

describe('pickFeatured', () => {
  it('returns sites in the featured order, not the data order', () => {
    const found = pickFeatured([site('a'), site('b'), site('c')], ['c', 'a'])
    expect(found.map((s) => s.slug)).toEqual(['c', 'a'])
  })

  it('skips slugs that do not exist', () => {
    expect(pickFeatured([site('a')], ['nope', 'a'])).toHaveLength(1)
  })

  it('shows both tent and RV sites', () => {
    const types = new Set(pickFeatured(mockSites).map((s) => s.type))
    expect(types).toEqual(new Set(['tent', 'rv']))
  })

  it('every featured slug exists in the mock data, without duplicates', () => {
    expect(pickFeatured(mockSites).map((s) => s.slug)).toEqual(FEATURED_SLUGS)
    expect(new Set(FEATURED_SLUGS).size).toBe(FEATURED_SLUGS.length)
  })
})

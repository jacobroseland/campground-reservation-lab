import { describe, expect, it } from 'vitest'
import {
  findAvailableSites,
  findSiteBySlug,
  InvalidSearchError,
  parseAvailabilityInput,
  parseSiteLookupInput,
} from './availability'
import type { Reservation, Site } from './types'

function site(id: string): Site {
  return {
    id,
    name: `Site ${id}`,
    slug: `site-${id}`,
    description: 'A test site.',
    type: 'tent',
    maxOccupancy: 4,
    hasHookups: false,
    nightlyPriceCents: 3000,
  }
}

const sites = [site('a'), site('b'), site('c')]

const reservations: Reservation[] = [
  { id: 'r1', siteId: 'a', checkIn: '2027-07-10', checkOut: '2027-07-14' },
  { id: 'r2', siteId: 'b', checkIn: '2027-08-01', checkOut: '2027-08-05' },
]

const ids = (found: Site[]) => found.map((s) => s.id)

describe('findAvailableSites', () => {
  it('returns every site when there is no range', () => {
    expect(ids(findAvailableSites(sites, reservations))).toEqual([
      'a',
      'b',
      'c',
    ])
  })

  it('returns a copy, not the original array', () => {
    expect(findAvailableSites(sites, reservations)).not.toBe(sites)
  })

  it('hides a site whose reservation overlaps the range', () => {
    const found = findAvailableSites(sites, reservations, {
      checkIn: '2027-07-12',
      checkOut: '2027-07-16',
    })
    expect(ids(found)).toEqual(['b', 'c'])
  })

  it('keeps a site when the range starts the day a stay ends', () => {
    const found = findAvailableSites(sites, reservations, {
      checkIn: '2027-07-14',
      checkOut: '2027-07-16',
    })
    expect(ids(found)).toEqual(['a', 'b', 'c'])
  })

  it('keeps a site when the range ends the day a stay starts', () => {
    const found = findAvailableSites(sites, reservations, {
      checkIn: '2027-07-08',
      checkOut: '2027-07-10',
    })
    expect(ids(found)).toEqual(['a', 'b', 'c'])
  })

  it('ignores reservations for other sites and other dates', () => {
    const found = findAvailableSites(sites, reservations, {
      checkIn: '2027-09-01',
      checkOut: '2027-09-03',
    })
    expect(ids(found)).toEqual(['a', 'b', 'c'])
  })

  it('can hide several sites at once', () => {
    const found = findAvailableSites(sites, reservations, {
      checkIn: '2027-01-01',
      checkOut: '2027-12-31',
    })
    expect(ids(found)).toEqual(['c'])
  })

  it('returns nothing when every site is taken', () => {
    expect(
      findAvailableSites([site('a')], reservations, {
        checkIn: '2027-07-11',
        checkOut: '2027-07-12',
      }),
    ).toEqual([])
  })
})

// These call the validator function directly. They prove its logic, not that
// the server function actually runs it; that is checked separately.
describe('parseAvailabilityInput', () => {
  it('accepts no input and an empty search as "no range"', () => {
    expect(parseAvailabilityInput(undefined)).toEqual({})
    expect(parseAvailabilityInput({})).toEqual({})
    expect(parseAvailabilityInput({ checkIn: '', checkOut: '' })).toEqual({})
  })

  it('accepts a valid range', () => {
    expect(
      parseAvailabilityInput({ checkIn: '2027-07-10', checkOut: '2027-07-14' }),
    ).toEqual({ range: { checkIn: '2027-07-10', checkOut: '2027-07-14' } })
  })

  it.each([
    ['only one date', { checkIn: '2027-07-10' }],
    ['a malformed date', { checkIn: 'banana', checkOut: '2027-07-14' }],
    [
      'a date that is not real',
      { checkIn: '2027-02-31', checkOut: '2027-03-05' },
    ],
    ['equal dates', { checkIn: '2027-07-10', checkOut: '2027-07-10' }],
    ['a reversed range', { checkIn: '2027-07-14', checkOut: '2027-07-10' }],
  ])('throws for %s', (_label, input) => {
    expect(() => parseAvailabilityInput(input)).toThrow(InvalidSearchError)
  })

  it('reports the problems on the error', () => {
    try {
      parseAvailabilityInput({ checkIn: '2027-07-14', checkOut: '2027-07-10' })
      expect.unreachable('should have thrown')
    } catch (error) {
      expect(error).toBeInstanceOf(InvalidSearchError)
      expect((error as InvalidSearchError).problems).toEqual([
        { field: 'checkOut', code: 'before-check-in' },
      ])
    }
  })

  it.each([
    ['a string', 'banana'],
    ['a number', 42],
    ['null', null],
    ['an array', ['2027-07-10']],
    ['a non-string date', { checkIn: 20270710, checkOut: '2027-07-14' }],
    ['an object date', { checkIn: { y: 2027 }, checkOut: '2027-07-14' }],
  ])('throws when the input is %s, whatever its declared type', (_l, input) => {
    expect(() => parseAvailabilityInput(input as never)).toThrow(
      InvalidSearchError,
    )
  })
})

describe('parseAvailabilityInput with filters', () => {
  it('returns validated filters, alone or with dates', () => {
    expect(parseAvailabilityInput({ type: 'rv', guests: '4' })).toEqual({
      filters: { type: 'rv', minGuests: 4 },
    })
    expect(
      parseAvailabilityInput({
        checkIn: '2027-07-10',
        checkOut: '2027-07-14',
        hookups: 'yes',
      }),
    ).toEqual({
      range: { checkIn: '2027-07-10', checkOut: '2027-07-14' },
      filters: { hookups: true },
    })
  })

  it('accepts the guest count as a number or as text', () => {
    expect(parseAvailabilityInput({ guests: 4 })).toEqual({
      filters: { minGuests: 4 },
    })
  })

  it('treats blank filters as unset', () => {
    expect(parseAvailabilityInput({ type: '', guests: '' })).toEqual({})
  })

  it.each([
    ['an unknown type', { type: 'boat' }],
    ['a non-numeric guest count', { guests: 'abc' }],
    ['zero guests', { guests: '0' }],
    ['hookups other than yes', { hookups: 'no' }],
    ['a boolean guest count', { guests: true }],
    ['an object type', { type: { a: 1 } }],
    ['a fractional guest count', { guests: 4.5 }],
  ])('throws for %s', (_label, input) => {
    expect(() => parseAvailabilityInput(input as never)).toThrow(
      InvalidSearchError,
    )
  })

  it('reports date and filter problems together', () => {
    try {
      parseAvailabilityInput({ checkIn: 'banana', checkOut: '', type: 'boat' })
      expect.unreachable('should have thrown')
    } catch (error) {
      expect((error as InvalidSearchError).problems).toEqual([
        { field: 'checkIn', code: 'malformed' },
        { field: 'checkOut', code: 'missing' },
        { field: 'type', code: 'malformed' },
      ])
    }
  })
})

describe('findSiteBySlug', () => {
  it('finds a site by its exact slug', () => {
    expect(findSiteBySlug(sites, 'site-b')?.id).toBe('b')
  })

  it('does not fold case, trim, or match inherited property names', () => {
    expect(findSiteBySlug(sites, 'Site-B')).toBeUndefined()
    expect(findSiteBySlug(sites, ' site-b')).toBeUndefined()
    expect(findSiteBySlug(sites, 'constructor')).toBeUndefined()
    expect(findSiteBySlug(sites, '')).toBeUndefined()
  })
})

describe('parseSiteLookupInput', () => {
  it('accepts a slug alone', () => {
    expect(parseSiteLookupInput({ slug: 'site-a' })).toEqual({ slug: 'site-a' })
  })

  it('accepts a slug with valid dates', () => {
    expect(
      parseSiteLookupInput({
        slug: 'site-a',
        checkIn: '2027-07-10',
        checkOut: '2027-07-12',
      }),
    ).toEqual({
      slug: 'site-a',
      range: { checkIn: '2027-07-10', checkOut: '2027-07-12' },
    })
  })

  it('rejects bad input and bad dates', () => {
    const bad = (input: unknown) =>
      parseSiteLookupInput(input as Parameters<typeof parseSiteLookupInput>[0])
    expect(() => bad(undefined)).toThrow(InvalidSearchError)
    expect(() => bad(['site-a'])).toThrow(InvalidSearchError)
    expect(() => bad({ slug: 5 })).toThrow(/slug must be a string/)
    expect(() => bad({})).toThrow(InvalidSearchError)
    expect(() =>
      bad({ slug: 'a', checkIn: '2027-07-12', checkOut: '2027-07-10' }),
    ).toThrow(InvalidSearchError)
  })
})

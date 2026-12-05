import { defaultParseSearch } from '@tanstack/react-router'
import { describe, expect, it } from 'vitest'
import { reservations, sites as mockSites } from '../server/mockDb.server'
import { findAvailableSites } from './availability'
import {
  evaluateFilters,
  filterSites,
  filtersToSearch,
  hasFilterParams,
  MAX_GUESTS,
  normalizeFilterSearch,
  normalizeSiteSearch,
  type FilterState,
  type SiteFilters,
} from './filters'
import type { Site } from './types'

// The route's real pipeline, like searchParsing.test.ts: the router's own
// parser (which JSON-parses values, so `guests=4` is the number 4), then our
// normalizer, then evaluation.
function stateFor(queryString: string): FilterState {
  return evaluateFilters(normalizeFilterSearch(defaultParseSearch(queryString)))
}

const valid = (filters: SiteFilters): FilterState => ({
  status: 'valid',
  filters,
})

describe('evaluateFilters', () => {
  it('is "none" when nothing is set, including blank and whitespace', () => {
    expect(evaluateFilters({})).toEqual({ status: 'none' })
    expect(evaluateFilters({ type: '', guests: '  ', hookups: '' })).toEqual({
      status: 'none',
    })
  })

  it('accepts each filter alone and all together', () => {
    expect(evaluateFilters({ type: 'tent' })).toEqual(valid({ type: 'tent' }))
    expect(evaluateFilters({ type: 'rv' })).toEqual(valid({ type: 'rv' }))
    expect(evaluateFilters({ guests: '4' })).toEqual(valid({ minGuests: 4 }))
    expect(evaluateFilters({ hookups: 'yes' })).toEqual(
      valid({ hookups: true }),
    )
    expect(
      evaluateFilters({ type: 'rv', guests: '6', hookups: 'yes' }),
    ).toEqual(valid({ type: 'rv', minGuests: 6, hookups: true }))
  })

  it('does not assume a tent site has no hookups', () => {
    expect(evaluateFilters({ type: 'tent', hookups: 'yes' })).toEqual(
      valid({ type: 'tent', hookups: true }),
    )
  })

  it('trims surrounding whitespace and reads leading zeros as the number', () => {
    expect(evaluateFilters({ type: ' rv ', guests: ' 4 ' })).toEqual(
      valid({ type: 'rv', minGuests: 4 }),
    )
    expect(evaluateFilters({ guests: '04' })).toEqual(valid({ minGuests: 4 }))
  })

  it('accepts the smallest and largest guest counts', () => {
    expect(evaluateFilters({ guests: '1' })).toEqual(valid({ minGuests: 1 }))
    expect(evaluateFilters({ guests: String(MAX_GUESTS) })).toEqual(
      valid({ minGuests: MAX_GUESTS }),
    )
  })

  it.each(['boat', 'RV', 'Tent', 'tent,rv', 'tents', 'null'])(
    'rejects the site type %j',
    (type) => {
      expect(evaluateFilters({ type })).toEqual({
        status: 'invalid',
        problems: [{ field: 'type', code: 'malformed' }],
      })
    },
  )

  it.each(['abc', '4.5', '-1', '+4', '1e1', '0x10', '4 4', '٤', '4%'])(
    'rejects the guest count %j as not a whole number',
    (guests) => {
      expect(evaluateFilters({ guests })).toEqual({
        status: 'invalid',
        problems: [{ field: 'guests', code: 'malformed' }],
      })
    },
  )

  it.each(['0', '00', String(MAX_GUESTS + 1), '99999999999999999999999'])(
    'rejects the guest count %j as out of range',
    (guests) => {
      expect(evaluateFilters({ guests })).toEqual({
        status: 'invalid',
        problems: [{ field: 'guests', code: 'out-of-range' }],
      })
    },
  )

  it.each(['no', 'true', '1', 'YES', 'on'])(
    'rejects the hookups value %j',
    (hookups) => {
      expect(evaluateFilters({ hookups })).toEqual({
        status: 'invalid',
        problems: [{ field: 'hookups', code: 'malformed' }],
      })
    },
  )

  it('reports every bad field at once, one problem each', () => {
    expect(
      evaluateFilters({ type: 'boat', guests: '0', hookups: 'no' }),
    ).toEqual({
      status: 'invalid',
      problems: [
        { field: 'type', code: 'malformed' },
        { field: 'guests', code: 'out-of-range' },
        { field: 'hookups', code: 'malformed' },
      ],
    })
  })

  it('is invalid when one field is bad even if the others are fine', () => {
    expect(evaluateFilters({ type: 'rv', guests: 'many' }).status).toBe(
      'invalid',
    )
  })
})

describe('through the router parser', () => {
  it('reads a normal query string', () => {
    expect(stateFor('type=rv&guests=4&hookups=yes')).toEqual(
      valid({ type: 'rv', minGuests: 4, hookups: true }),
    )
  })

  it('handles what the router turns into non-strings', () => {
    // The router parses 4 as a number, `1e1` as 10, and `true`/`null` as
    // booleans/null; normalizing to strings keeps the page from crashing.
    expect(stateFor('guests=4')).toEqual(valid({ minGuests: 4 }))
    expect(stateFor('guests=1e1')).toEqual(valid({ minGuests: 10 }))
    expect(stateFor('hookups=true').status).toBe('invalid')
    expect(stateFor('type=null')).toEqual({ status: 'none' })
    expect(stateFor('guests=%5B4%5D').status).toBe('invalid')
  })

  it('treats the empty values a no-JavaScript form submits as unset', () => {
    expect(stateFor('type=&guests=&checkIn=&checkOut=')).toEqual({
      status: 'none',
    })
  })
})

describe('normalizeSiteSearch', () => {
  it('keeps dates and filters together, as strings', () => {
    expect(
      normalizeSiteSearch({
        checkIn: '2027-07-12',
        checkOut: '2027-07-16',
        type: 'rv',
        guests: 4,
        hookups: 'yes',
        other: 'ignored',
      }),
    ).toEqual({
      checkIn: '2027-07-12',
      checkOut: '2027-07-16',
      type: 'rv',
      guests: 4,
      hookups: 'yes',
    })
  })
})

describe('URL form of the guest count', () => {
  it('is a number when plain, so the router writes guests=4 and not guests="4"', () => {
    expect(normalizeFilterSearch({ guests: 4 }).guests).toBe(4)
    expect(normalizeFilterSearch({ guests: '4' }).guests).toBe(4)
    expect(filtersToSearch({ minGuests: 6 }).guests).toBe(6)
    expect(normalizeFilterSearch({ guests: '0' }).guests).toBe(0)
    // Invalid, but still written without quotes.
    expect(normalizeFilterSearch({ guests: '4.5' }).guests).toBe(4.5)
    expect(normalizeFilterSearch({ guests: '-1' }).guests).toBe(-1)
  })

  it('stays text when it is not a plain count, and is still judged invalid', () => {
    for (const guests of ['abc', '04', '1e1', '+4']) {
      expect(typeof normalizeFilterSearch({ guests }).guests).toBe('string')
    }
    expect(
      evaluateFilters(normalizeFilterSearch({ guests: 'abc' })).status,
    ).toBe('invalid')
  })
})

describe('hasFilterParams and filtersToSearch', () => {
  it('detects any present value, even an invalid one', () => {
    expect(hasFilterParams({})).toBe(false)
    expect(hasFilterParams({ type: 'boat' })).toBe(true)
  })

  it('round-trips valid filters through their canonical URL values', () => {
    const all: SiteFilters[] = [
      {},
      { type: 'tent' },
      { minGuests: 6 },
      { hookups: true },
      { type: 'rv', minGuests: 8, hookups: true },
    ]
    for (const filters of all) {
      const search = filtersToSearch(filters)
      const state = evaluateFilters(search)
      expect(state).toEqual(
        Object.keys(filters).length === 0 ? { status: 'none' } : valid(filters),
      )
    }
  })
})

const site = (overrides: Partial<Site> & { id: string }): Site => ({
  slug: overrides.id,
  name: overrides.id,
  description: 'A test site.',
  type: 'tent',
  maxOccupancy: 4,
  hasHookups: false,
  nightlyPriceCents: 3000,
  ...overrides,
})

describe('filterSites', () => {
  const sites = [
    site({ id: 'tent-2', type: 'tent', maxOccupancy: 2 }),
    site({ id: 'tent-6', type: 'tent', maxOccupancy: 6 }),
    site({ id: 'tent-4-hookups', type: 'tent', hasHookups: true }),
    site({ id: 'rv-4', type: 'rv', hasHookups: true }),
    site({ id: 'rv-8', type: 'rv', maxOccupancy: 8, hasHookups: true }),
    site({ id: 'rv-6-no-hookups', type: 'rv', maxOccupancy: 6 }),
  ]
  const ids = (found: Site[]) => found.map((s) => s.id)

  it('returns every site, in order, when there are no filters', () => {
    const found = filterSites(sites, {})
    expect(ids(found)).toEqual(ids([...sites]))
    expect(found).not.toBe(sites)
  })

  it('filters by type', () => {
    expect(ids(filterSites(sites, { type: 'rv' }))).toEqual([
      'rv-4',
      'rv-8',
      'rv-6-no-hookups',
    ])
  })

  it('treats the guest count as "sleeps at least", inclusive', () => {
    expect(ids(filterSites(sites, { minGuests: 6 }))).toEqual([
      'tent-6',
      'rv-8',
      'rv-6-no-hookups',
    ])
    expect(ids(filterSites(sites, { minGuests: 9 }))).toEqual([])
  })

  it('filters by hookups without looking at the type', () => {
    expect(ids(filterSites(sites, { hookups: true }))).toEqual([
      'tent-4-hookups',
      'rv-4',
      'rv-8',
    ])
  })

  it('requires every filter to pass', () => {
    expect(
      ids(filterSites(sites, { type: 'rv', minGuests: 6, hookups: true })),
    ).toEqual(['rv-8'])
    expect(ids(filterSites(sites, { type: 'tent', hookups: true }))).toEqual([
      'tent-4-hookups',
    ])
  })

  it('does not change the sites it is given', () => {
    const before = JSON.stringify(sites)
    filterSites(sites, { type: 'rv', hookups: true })
    expect(JSON.stringify(sites)).toBe(before)
  })
})

describe('filters combined with availability', () => {
  const ranges = [
    undefined,
    { checkIn: '2027-07-12', checkOut: '2027-07-16' },
    { checkIn: '2027-07-14', checkOut: '2027-07-15' },
    { checkIn: '2027-07-01', checkOut: '2027-08-01' },
  ]
  const filterSets: SiteFilters[] = [
    {},
    { type: 'tent' },
    { type: 'rv', hookups: true },
    { minGuests: 5 },
    { type: 'tent', minGuests: 4, hookups: true },
  ]

  it('equals the intersection, whichever is applied first', () => {
    for (const range of ranges) {
      for (const filters of filterSets) {
        const filteredFirst = findAvailableSites(
          filterSites(mockSites, filters),
          reservations,
          range,
        )
        const availableFirst = filterSites(
          findAvailableSites(mockSites, reservations, range),
          filters,
        )
        const free = new Set(
          findAvailableSites(mockSites, reservations, range).map((s) => s.id),
        )
        const matching = new Set(
          filterSites(mockSites, filters).map((s) => s.id),
        )
        const expected = mockSites
          .filter((s) => free.has(s.id) && matching.has(s.id))
          .map((s) => s.id)

        expect(filteredFirst.map((s) => s.id)).toEqual(expected)
        expect(availableFirst.map((s) => s.id)).toEqual(expected)
      }
    }
  })

  it('gives known answers on the mock data', () => {
    // RV sites sleeping 6 or more: Pine Ridge (6 guests) and Trailhead (8).
    // Pine Ridge is booked 8-12 and 14-18 July; Trailhead all of July.
    const rvBig: SiteFilters = { type: 'rv', minGuests: 6 }
    const slugs = (range?: { checkIn: string; checkOut: string }) =>
      findAvailableSites(
        filterSites(mockSites, rvBig),
        reservations,
        range,
      ).map((s) => s.slug)
    expect(slugs()).toEqual(['pine-ridge', 'trailhead-pull-through'])
    // 12-14 July is exactly Pine Ridge's gap between its two bookings.
    expect(slugs({ checkIn: '2027-07-12', checkOut: '2027-07-14' })).toEqual([
      'pine-ridge',
    ])
    expect(slugs({ checkIn: '2027-07-12', checkOut: '2027-07-16' })).toEqual([])
    expect(slugs({ checkIn: '2027-07-12', checkOut: '2027-07-13' })).toEqual([
      'pine-ridge',
    ])
    expect(slugs({ checkIn: '2027-08-01', checkOut: '2027-08-03' })).toEqual([
      'pine-ridge',
      'trailhead-pull-through',
    ])
  })
})

import { describe, expect, it } from 'vitest'
import { reservations, sites } from '../server/mockDb.server'
import { unmetFilters } from './filters'
import { runMapSearch, runSearch } from './siteSearch'
import { isMapMatch } from './mapStatus'

const TODAY = '2026-12-05'
const bySlug = (slug: string) => sites.find((s) => s.slug === slug)!

describe('runMapSearch', () => {
  it('always returns every site', () => {
    const result = runMapSearch(
      sites,
      reservations,
      {
        range: { checkIn: '2027-07-10', checkOut: '2027-07-14' },
        filters: { type: 'rv' },
      },
      TODAY,
    )
    expect(result.sites).toHaveLength(sites.length)
  })

  it('with no search: nothing is unmet or booked, and tonight is given for every site', () => {
    const result = runMapSearch(sites, reservations, {}, TODAY)
    for (const site of sites) {
      expect(result.statuses[site.id]).toEqual({
        unmet: [],
        bookedForDates: false,
      })
      expect(result.tonight?.statuses[site.id]).toBeDefined()
    }
  })

  it('with dates, tonight is left out', () => {
    const result = runMapSearch(
      sites,
      reservations,
      { range: { checkIn: '2027-07-10', checkOut: '2027-07-14' } },
      TODAY,
    )
    expect(result.tonight).toBeUndefined()
  })

  it('keeps filter mismatch and booked-for-dates apart', () => {
    // Pine Ridge has fixed reservations around 2027-07-10..14 in the mock data.
    const input = {
      range: { checkIn: '2027-07-10', checkOut: '2027-07-14' },
      filters: { type: 'tent' as const },
    }
    const result = runMapSearch(sites, reservations, input, TODAY)
    const pine = result.statuses[bySlug('pine-ridge').id]
    expect(pine.unmet).toEqual(['type']) // an RV site fails the tent filter
    const booked = Object.entries(result.statuses).filter(
      ([, s]) => s.bookedForDates,
    )
    expect(booked.length).toBeGreaterThan(0)
    // A booked tent site matches the filter: the two reasons are independent.
    const bookedTent = booked.find(
      ([id]) => sites.find((s) => s.id === id)!.type === 'tent',
    )
    if (bookedTent) expect(bookedTent[1].unmet).toEqual([])
  })

  it('agrees with the list search: a site is a match exactly when the list shows it', () => {
    const inputs = [
      {},
      { filters: { type: 'rv' as const } },
      { filters: { minGuests: 6 } },
      { filters: { hookups: true as const } },
      { range: { checkIn: '2027-07-10', checkOut: '2027-07-14' } },
      {
        range: { checkIn: '2027-07-12', checkOut: '2027-07-16' },
        filters: { type: 'rv' as const, hookups: true as const },
      },
    ]
    for (const input of inputs) {
      const map = runMapSearch(sites, reservations, input, TODAY)
      const listed = runSearch(sites, reservations, input, TODAY).sites.map(
        (s) => s.id,
      )
      const matching = sites
        .filter((s) => isMapMatch(map.statuses[s.id]))
        .map((s) => s.id)
      expect(matching).toEqual(listed)
    }
  })
})

describe('unmetFilters', () => {
  const rv = bySlug('pine-ridge')
  const tent = bySlug('cedar-nook')

  it('is empty when there are no filters', () => {
    expect(unmetFilters(tent, {})).toEqual([])
  })

  it('names each failed filter, in a fixed order', () => {
    expect(
      unmetFilters(tent, { type: 'rv', minGuests: 6, hookups: true }),
    ).toEqual(['type', 'guests', 'hookups'])
  })

  it('names only the failed ones', () => {
    expect(unmetFilters(rv, { type: 'rv', minGuests: 99 })).toEqual(['guests'])
  })
})

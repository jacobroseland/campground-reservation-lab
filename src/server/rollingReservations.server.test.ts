import { describe, expect, it } from 'vitest'
import { findAvailableSites } from '../lib/availability'
import { addDays, rangesOverlap } from '../lib/dates'
import { runSearch, runSiteLookup } from '../lib/siteSearch'
import { reservations as fixed, sites } from './mockDb.server'
import {
  assertNoOverlaps,
  rollingReservations,
} from './rollingReservations.server'

/** Every day from `from` for `count` days. */
function days(from: string, count: number): string[] {
  return Array.from({ length: count }, (_, i) => addDays(from, i))
}

// Far from every fixed reservation (they are all in July and August 2027),
// near them, and inside them.
const SWEEP = [
  ...days('2026-12-01', 40),
  ...days('2027-06-15', 90),
  ...days('2028-01-01', 5),
]

const withRolling = (today: string) => [
  ...fixed,
  ...rollingReservations(today, sites, fixed),
]

describe('rolling demo reservations', () => {
  it('never overlap a fixed or another rolling reservation, on any day', () => {
    for (const today of SWEEP) {
      expect(() => assertNoOverlaps(withRolling(today))).not.toThrow()
    }
  })

  it('assertNoOverlaps does throw for a real collision', () => {
    expect(() =>
      assertNoOverlaps([
        {
          id: 'x',
          siteId: 'site-01',
          checkIn: '2027-07-10',
          checkOut: '2027-07-14',
        },
        {
          id: 'y',
          siteId: 'site-01',
          checkIn: '2027-07-13',
          checkOut: '2027-07-15',
        },
      ]),
    ).toThrow(/overlap/)
  })

  it('ids are unique and carry the mock prefix', () => {
    for (const today of SWEEP) {
      const ids = withRolling(today).map((r) => r.id)
      expect(new Set(ids).size).toBe(ids.length)
    }
    const rolling = rollingReservations('2026-12-05', sites, fixed)
    expect(rolling.every((r) => r.id.startsWith('mock-res-'))).toBe(true)
  })

  it('gives a booked site, a same-day turnover and a later arrival when 3 sites are free', () => {
    expect(rollingReservations('2026-12-05', sites, fixed)).toEqual([
      {
        id: 'mock-res-rolling-1',
        siteId: 'site-01',
        checkIn: '2026-12-04',
        checkOut: '2026-12-07',
      },
      {
        id: 'mock-res-rolling-2',
        siteId: 'site-02',
        checkIn: '2026-12-02',
        checkOut: '2026-12-05',
      },
      {
        id: 'mock-res-rolling-3',
        siteId: 'site-03',
        checkIn: '2026-12-06',
        checkOut: '2026-12-09',
      },
    ])
  })

  it('skips sites that have a fixed reservation near today', () => {
    // site-01 has a fixed stay from 2027-07-10, so it is not used then.
    const rolling = rollingReservations('2027-07-08', sites, fixed)
    expect(rolling.map((r) => r.siteId)).not.toContain('site-01')
    expect(rolling.map((r) => r.siteId)).not.toContain('site-05')
    expect(rolling.map((r) => r.siteId)).not.toContain('site-03')
    expect(rolling.map((r) => r.siteId)).not.toContain('site-07')
  })

  it('leaves every fixed-date search result unchanged when today is far from them', () => {
    const searches = [
      { checkIn: '2027-07-10', checkOut: '2027-07-14' },
      { checkIn: '2027-07-14', checkOut: '2027-07-15' },
      { checkIn: '2027-07-01', checkOut: '2027-08-05' },
    ]
    const baseline = searches.map((range) =>
      findAvailableSites(sites, fixed, range).map((s) => s.id),
    )
    for (const today of days('2026-12-01', 60)) {
      const all = withRolling(today)
      searches.forEach((range, i) => {
        expect(findAvailableSites(sites, all, range).map((s) => s.id)).toEqual(
          baseline[i],
        )
      })
    }
  })

  it('leaves them unchanged even when today is inside the fixed dates', () => {
    // The generator avoids busy sites, so fixed stays keep their answers.
    const range = { checkIn: '2027-07-10', checkOut: '2027-07-14' }
    const baseline = findAvailableSites(sites, fixed, range).map((s) => s.id)
    for (const today of days('2027-07-03', 20)) {
      const rolling = rollingReservations(today, sites, fixed)
      const after = findAvailableSites(sites, withRolling(today), range).map(
        (s) => s.id,
      )
      // Anything lost from the baseline is only due to a rolling stay that
      // genuinely overlaps this search, never a fixed-date change.
      for (const id of baseline) {
        if (!after.includes(id)) {
          const hit = rolling.some(
            (r) => r.siteId === id && rangesOverlap(r, range),
          )
          expect(hit).toBe(true)
        }
      }
    }
  })
})

describe('tonight status consistency (mock data)', () => {
  it('a site is booked tonight exactly when a search for tonight omits it', () => {
    for (const today of SWEEP) {
      const all = withRolling(today)
      const { tonight } = runSearch(sites, all, {}, today)
      const free = findAvailableSites(sites, all, {
        checkIn: today,
        checkOut: addDays(today, 1),
      }).map((s) => s.id)
      for (const site of sites) {
        expect(tonight!.statuses[site.id] === 'available').toBe(
          free.includes(site.id),
        )
      }
    }
  })

  it('a card and its detail page agree for every site on every day', () => {
    for (const today of SWEEP) {
      const all = withRolling(today)
      const list = runSearch(sites, all, {}, today)
      for (const site of sites) {
        const detail = runSiteLookup(sites, all, { slug: site.slug }, today)
        expect(detail.tonight?.statuses[site.id]).toBe(
          list.tonight!.statuses[site.id],
        )
        expect(detail.tonight?.date).toBe(list.tonight!.date)
      }
    }
  })

  it('shows both pills on an ordinary day', () => {
    const { tonight } = runSearch(
      sites,
      withRolling('2026-12-05'),
      {},
      '2026-12-05',
    )
    const values = Object.values(tonight!.statuses)
    expect(values).toContain('booked')
    expect(values).toContain('available')
  })

  it('lists booked sites too when there are no dates (filters only narrow)', () => {
    const today = '2026-12-05'
    const result = runSearch(
      sites,
      withRolling(today),
      { filters: { type: 'tent' } },
      today,
    )
    expect(result.sites.every((s) => s.type === 'tent')).toBe(true)
    expect(result.sites.map((s) => s.id)).toContain('site-01') // booked tonight, still listed
    expect(result.tonight!.statuses['site-01']).toBe('booked')
  })

  it('has no tonight status when dates are searched', () => {
    const range = { checkIn: '2027-07-10', checkOut: '2027-07-14' }
    const result = runSearch(
      sites,
      withRolling('2026-12-05'),
      { range },
      '2026-12-05',
    )
    expect(result.tonight).toBeUndefined()
    expect(result.sites.map((s) => s.id)).toEqual(
      findAvailableSites(sites, fixed, range).map((s) => s.id),
    )
    const detail = runSiteLookup(
      sites,
      withRolling('2026-12-05'),
      { slug: 'fern-hollow', range },
      '2026-12-05',
    )
    expect(detail.tonight).toBeNull()
    expect(detail.available).toBe(false)
  })

  it('reports an unknown slug as not found', () => {
    expect(runSiteLookup(sites, fixed, { slug: 'nope' }, '2026-12-05')).toEqual(
      {
        site: null,
        available: null,
        tonight: null,
      },
    )
  })
})

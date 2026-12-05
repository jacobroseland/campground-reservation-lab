import { describe, expect, it } from 'vitest'
import { tonightRange, tonightStatus } from './tonight'
import type { Reservation, Site } from './types'

const site = (id: string): Site => ({
  id,
  name: id,
  slug: id,
  description: 'A site for testing purposes only.',
  type: 'tent',
  maxOccupancy: 4,
  hasHookups: false,
  nightlyPriceCents: 3000,
})
const stay = (
  siteId: string,
  checkIn: string,
  checkOut: string,
): Reservation => ({ id: `r-${siteId}-${checkIn}`, siteId, checkIn, checkOut })

const sites = [site('a'), site('b'), site('c'), site('d'), site('e')]

describe('tonightStatus', () => {
  it('the night is [today, tomorrow)', () => {
    expect(tonightRange('2026-12-31')).toEqual({
      checkIn: '2026-12-31',
      checkOut: '2027-01-01',
    })
  })

  it('marks a site booked when a stay covers tonight', () => {
    const result = tonightStatus(
      sites,
      [stay('a', '2026-12-04', '2026-12-07')],
      '2026-12-05',
    )
    expect(result.date).toBe('2026-12-05')
    expect(result.statuses.a).toBe('booked')
    expect(result.statuses.b).toBe('available')
  })

  it('a stay that starts tonight is booked tonight', () => {
    expect(
      tonightStatus(
        sites,
        [stay('a', '2026-12-05', '2026-12-06')],
        '2026-12-05',
      ).statuses.a,
    ).toBe('booked')
  })

  it('same-day turnover: a stay checking out today leaves tonight free', () => {
    expect(
      tonightStatus(
        sites,
        [stay('a', '2026-12-02', '2026-12-05')],
        '2026-12-05',
      ).statuses.a,
    ).toBe('available')
  })

  it('a stay starting tomorrow leaves tonight free', () => {
    expect(
      tonightStatus(
        sites,
        [stay('a', '2026-12-06', '2026-12-08')],
        '2026-12-05',
      ).statuses.a,
    ).toBe('available')
  })

  it('ignores other sites and past or distant stays', () => {
    const result = tonightStatus(
      sites,
      [
        stay('b', '2026-12-04', '2026-12-07'),
        stay('c', '2026-11-01', '2026-11-05'),
        stay('d', '2027-07-10', '2027-07-14'),
      ],
      '2026-12-05',
    )
    expect(result.statuses).toEqual({
      a: 'available',
      b: 'booked',
      c: 'available',
      d: 'available',
      e: 'available',
    })
  })

  it('exposes only statuses, never reservation data', () => {
    const result = tonightStatus(
      sites,
      [stay('a', '2026-12-04', '2026-12-07')],
      '2026-12-05',
    )
    expect(JSON.stringify(result)).not.toContain('2026-12-07')
    expect(Object.keys(result).sort()).toEqual(['date', 'statuses'])
  })
})

import { describe, expect, it } from 'vitest'
import { estimateLodging } from './pricing'

describe('estimateLodging', () => {
  it('multiplies whole nights by the nightly rate, in integer cents', () => {
    expect(
      estimateLodging(3200, { checkIn: '2027-07-10', checkOut: '2027-07-14' }),
    ).toEqual({ nights: 4, subtotalCents: 12800 })
  })

  it('counts one night for consecutive days', () => {
    expect(
      estimateLodging(5500, { checkIn: '2027-07-14', checkOut: '2027-07-15' }),
    ).toEqual({ nights: 1, subtotalCents: 5500 })
  })

  it('counts across month and leap-year boundaries', () => {
    expect(
      estimateLodging(1000, { checkIn: '2028-02-28', checkOut: '2028-03-02' })
        .nights,
    ).toBe(3)
    expect(
      estimateLodging(1000, { checkIn: '2027-02-28', checkOut: '2027-03-02' })
        .nights,
    ).toBe(2)
  })

  it('stays exact for long stays (no floating-point drift)', () => {
    expect(
      estimateLodging(2999, { checkIn: '2027-07-01', checkOut: '2027-08-01' })
        .subtotalCents,
    ).toBe(31 * 2999)
  })
})

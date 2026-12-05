import { describe, expect, it } from 'vitest'
import { searchForLinks, validPartsOf } from './searchLinks'

describe('searchForLinks(validPartsOf(...))', () => {
  const carry = (search: Parameters<typeof validPartsOf>[0]) =>
    searchForLinks(validPartsOf(search))

  it('carries valid dates and filters', () => {
    expect(
      carry({
        checkIn: '2027-07-10',
        checkOut: '2027-07-14',
        type: 'rv',
        guests: 4,
        hookups: 'yes',
      }),
    ).toEqual({
      checkIn: '2027-07-10',
      checkOut: '2027-07-14',
      type: 'rv',
      guests: 4,
      hookups: 'yes',
    })
  })

  it('carries nothing for an empty search', () => {
    expect(carry({})).toEqual({
      checkIn: undefined,
      checkOut: undefined,
    })
  })

  it('drops invalid dates but keeps valid filters', () => {
    expect(
      carry({ checkIn: '2027-07-14', checkOut: '2027-07-10', type: 'tent' }),
    ).toEqual({ checkIn: undefined, checkOut: undefined, type: 'tent' })
  })

  it('drops a half-filled date pair', () => {
    expect(carry({ checkIn: '2027-07-10' }).checkIn).toBeUndefined()
  })

  it('drops invalid filters but keeps valid dates', () => {
    expect(
      carry({ checkIn: '2027-07-10', checkOut: '2027-07-14', guests: 99 }),
    ).toEqual({ checkIn: '2027-07-10', checkOut: '2027-07-14' })
  })
})

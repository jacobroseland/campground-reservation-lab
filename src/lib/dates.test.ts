import { describe, expect, it } from 'vitest'
import {
  addDays,
  countNights,
  evaluateDateSearch,
  isRealIsoDate,
  normalizeDateSearch,
  rangesOverlap,
  type DateSearchState,
} from './dates'

describe('isRealIsoDate', () => {
  it.each(['2027-07-10', '2028-02-29', '2027-12-31'])('accepts %s', (value) => {
    expect(isRealIsoDate(value)).toBe(true)
  })

  it.each([
    ['not a date', 'banana'],
    ['empty', ''],
    ['year only', '2027'],
    ['missing zero padding', '2027-7-10'],
    ['has a time', '2027-07-10T00:00:00Z'],
    ['day 31 in a 28-day month', '2027-02-31'],
    ['Feb 29 in a non-leap year', '2027-02-29'],
    ['month 13', '2027-13-01'],
    ['day 0', '2027-07-00'],
  ])('rejects %s', (_label, value) => {
    expect(isRealIsoDate(value)).toBe(false)
  })
})

describe('evaluateDateSearch', () => {
  const none: DateSearchState = { status: 'none' }

  it.each([
    ['both absent', undefined, undefined],
    ['both empty (what an empty GET form sends)', '', ''],
    ['both blank', '  ', ' '],
    ['one empty, one absent', '', undefined],
  ])('is "none" when %s', (_label, checkIn, checkOut) => {
    expect(evaluateDateSearch(checkIn, checkOut)).toEqual(none)
  })

  it('is valid for a real range, and trims the values', () => {
    expect(evaluateDateSearch(' 2027-07-10 ', '2027-07-14')).toEqual({
      status: 'valid',
      range: { checkIn: '2027-07-10', checkOut: '2027-07-14' },
    })
  })

  it('accepts a one-night stay across a month boundary', () => {
    expect(evaluateDateSearch('2027-07-31', '2027-08-01')).toEqual({
      status: 'valid',
      range: { checkIn: '2027-07-31', checkOut: '2027-08-01' },
    })
  })

  it.each([
    [
      'only check-in',
      '2027-07-10',
      undefined,
      [{ field: 'checkOut', code: 'missing' }],
    ],
    [
      'only check-out',
      undefined,
      '2027-07-14',
      [{ field: 'checkIn', code: 'missing' }],
    ],
    [
      'check-in is blank but check-out is set',
      '',
      '2027-07-14',
      [{ field: 'checkIn', code: 'missing' }],
    ],
    [
      'malformed check-in',
      'banana',
      '2027-07-14',
      [{ field: 'checkIn', code: 'malformed' }],
    ],
    [
      'check-out is not a real day',
      '2027-07-10',
      '2027-02-31',
      [{ field: 'checkOut', code: 'malformed' }],
    ],
    [
      'both malformed',
      'banana',
      '2027',
      [
        { field: 'checkIn', code: 'malformed' },
        { field: 'checkOut', code: 'malformed' },
      ],
    ],
    [
      'malformed check-in and missing check-out',
      'banana',
      undefined,
      [
        { field: 'checkIn', code: 'malformed' },
        { field: 'checkOut', code: 'missing' },
      ],
    ],
    [
      'equal dates',
      '2027-07-10',
      '2027-07-10',
      [{ field: 'checkOut', code: 'same-day' }],
    ],
    [
      'check-out before check-in',
      '2027-07-14',
      '2027-07-10',
      [{ field: 'checkOut', code: 'before-check-in' }],
    ],
  ])('is invalid when %s', (_label, checkIn, checkOut, problems) => {
    expect(evaluateDateSearch(checkIn, checkOut)).toEqual({
      status: 'invalid',
      problems,
    })
  })
})

describe('normalizeDateSearch', () => {
  it('passes real strings through, trimmed', () => {
    expect(
      normalizeDateSearch({ checkIn: ' 2027-07-10 ', checkOut: '2027-07-14' }),
    ).toEqual({ checkIn: '2027-07-10', checkOut: '2027-07-14' })
  })

  it('turns empty, blank and missing values into undefined', () => {
    expect(normalizeDateSearch({ checkIn: '', checkOut: '   ' })).toEqual({
      checkIn: undefined,
      checkOut: undefined,
    })
    expect(normalizeDateSearch({})).toEqual({
      checkIn: undefined,
      checkOut: undefined,
    })
    expect(normalizeDateSearch({ checkIn: null })).toEqual({
      checkIn: undefined,
      checkOut: undefined,
    })
  })

  it('turns numbers, arrays and objects into strings instead of throwing', () => {
    const result = normalizeDateSearch({
      checkIn: 2027,
      checkOut: ['2027-07-14'],
    })
    expect(result).toEqual({ checkIn: '2027', checkOut: '["2027-07-14"]' })
    // ...which the date check then reports as malformed.
    expect(evaluateDateSearch(result.checkIn, result.checkOut)).toEqual({
      status: 'invalid',
      problems: [
        { field: 'checkIn', code: 'malformed' },
        { field: 'checkOut', code: 'malformed' },
      ],
    })
  })

  it('drops unrelated search params', () => {
    expect(normalizeDateSearch({ utm: 'x', checkIn: '2027-07-10' })).toEqual({
      checkIn: '2027-07-10',
      checkOut: undefined,
    })
  })
})

describe('countNights', () => {
  it.each([
    ['2027-07-10', '2027-07-14', 4],
    ['2027-07-31', '2027-08-01', 1],
    ['2027-12-30', '2028-01-02', 3],
    ['2028-02-28', '2028-03-01', 2], // leap year
    ['2027-02-28', '2027-03-01', 1], // non-leap year
  ])('%s to %s is %i nights', (checkIn, checkOut, nights) => {
    expect(countNights({ checkIn, checkOut })).toBe(nights)
  })
})

describe('rangesOverlap', () => {
  const stay = { checkIn: '2027-07-10', checkOut: '2027-07-14' }

  it.each([
    ['identical', '2027-07-10', '2027-07-14'],
    ['starts inside', '2027-07-12', '2027-07-16'],
    ['ends inside', '2027-07-08', '2027-07-11'],
    ['contains the stay', '2027-07-01', '2027-07-31'],
    ['sits inside the stay', '2027-07-11', '2027-07-13'],
  ])('overlaps when the other range is %s', (_label, checkIn, checkOut) => {
    expect(rangesOverlap(stay, { checkIn, checkOut })).toBe(true)
    expect(rangesOverlap({ checkIn, checkOut }, stay)).toBe(true)
  })

  it('does not overlap when one stay leaves the day the other arrives', () => {
    const next = { checkIn: '2027-07-14', checkOut: '2027-07-16' }
    const previous = { checkIn: '2027-07-08', checkOut: '2027-07-10' }
    expect(rangesOverlap(stay, next)).toBe(false)
    expect(rangesOverlap(next, stay)).toBe(false)
    expect(rangesOverlap(stay, previous)).toBe(false)
    expect(rangesOverlap(previous, stay)).toBe(false)
  })

  it('does not overlap when ranges are far apart', () => {
    expect(
      rangesOverlap(stay, { checkIn: '2027-09-01', checkOut: '2027-09-05' }),
    ).toBe(false)
  })
})

describe('addDays', () => {
  it('moves across month, year and leap-day boundaries', () => {
    expect(addDays('2027-07-31', 1)).toBe('2027-08-01')
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29')
    expect(addDays('2027-03-01', -1)).toBe('2027-02-28')
    expect(addDays('2027-07-10', 0)).toBe('2027-07-10')
  })
})

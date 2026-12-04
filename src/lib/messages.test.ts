import { describe, expect, it } from 'vitest'
import { evaluateDateSearch, type DateProblem } from './dates'
import { formatPrice } from './format'
import { describeProblem, plural, summarizeSearch } from './messages'

describe('describeProblem', () => {
  it.each<[DateProblem, string]>([
    [{ field: 'checkIn', code: 'missing' }, 'Add a check-in date to search.'],
    [{ field: 'checkOut', code: 'missing' }, 'Add a check-out date to search.'],
    [
      { field: 'checkIn', code: 'malformed' },
      'Check-in must be a date like 2027-07-10.',
    ],
    [
      { field: 'checkOut', code: 'malformed' },
      'Check-out must be a date like 2027-07-10.',
    ],
    [
      { field: 'checkOut', code: 'same-day' },
      'Check-out must be at least one night after check-in.',
    ],
    [
      { field: 'checkOut', code: 'before-check-in' },
      'Check-out must be after check-in.',
    ],
  ])('words %j', (problem, sentence) => {
    expect(describeProblem(problem)).toBe(sentence)
  })
})

describe('plural', () => {
  it.each([
    [0, '0 sites'],
    [1, '1 site'],
    [2, '2 sites'],
  ])('%i -> %s', (count, text) => {
    expect(plural(count, 'site')).toBe(text)
  })
})

describe('summarizeSearch', () => {
  const valid = evaluateDateSearch('2027-07-12', '2027-07-16')

  it('counts all sites when there is no search', () => {
    expect(summarizeSearch({ status: 'none' }, 8)).toBe('8 sites.')
    expect(summarizeSearch({ status: 'none' }, 1)).toBe('1 site.')
  })

  it('reports available sites and nights for a valid search', () => {
    expect(summarizeSearch(valid, 4)).toBe(
      '4 sites available from 2027-07-12 to 2027-07-16 (4 nights).',
    )
    expect(
      summarizeSearch(evaluateDateSearch('2027-07-12', '2027-07-13'), 1),
    ).toBe('1 site available from 2027-07-12 to 2027-07-13 (1 night).')
  })

  it('says so when nothing is available', () => {
    expect(summarizeSearch(valid, 0)).toBe(
      'No sites available from 2027-07-12 to 2027-07-16 (4 nights).',
    )
  })

  it('asks for a fix when the search is invalid, whatever the count', () => {
    const invalid = evaluateDateSearch('2027-07-12', undefined)
    expect(summarizeSearch(invalid, 0)).toBe(
      'Fix the dates to search availability.',
    )
  })
})

describe('formatPrice', () => {
  it.each([
    [3200, '$32.00'],
    [5, '$0.05'],
    [123456, '$1,234.56'],
  ])('%i cents -> %s', (cents, text) => {
    expect(formatPrice(cents)).toBe(text)
  })
})

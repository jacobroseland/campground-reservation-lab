import { describe, expect, it } from 'vitest'
import { evaluateDateSearch, type DateProblem } from './dates'
import { evaluateFilters } from './filters'
import { formatPrice } from './format'
import type { FilterProblem } from './filters'
import {
  describeFilterProblem,
  describeFilters,
  describeProblem,
  plural,
  summarizeSearch,
} from './messages'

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

describe('describeFilterProblem', () => {
  it.each<[FilterProblem, string]>([
    [{ field: 'type', code: 'malformed' }, 'Site type must be tent or RV.'],
    [
      { field: 'hookups', code: 'malformed' },
      'Hookups can only be set to yes.',
    ],
    [
      { field: 'guests', code: 'malformed' },
      'Guests must be a whole number, like 4.',
    ],
    [
      { field: 'guests', code: 'out-of-range' },
      'Guests must be between 1 and 50.',
    ],
  ])('words %j', (problem, text) => {
    expect(describeFilterProblem(problem)).toBe(text)
  })
})

describe('describeFilters', () => {
  it.each<[Parameters<typeof describeFilters>[0], string]>([
    [{}, ''],
    [{ type: 'tent' }, 'Tent sites'],
    [{ type: 'rv' }, 'RV sites'],
    [{ minGuests: 4 }, 'Sites, sleeping 4 or more'],
    [{ hookups: true }, 'Sites, with hookups'],
    [{ type: 'tent', hookups: true }, 'Tent sites, with hookups'],
    [
      { type: 'rv', minGuests: 6, hookups: true },
      'RV sites, sleeping 6 or more, with hookups',
    ],
  ])('describes %j as %j', (filters, text) => {
    expect(describeFilters(filters)).toBe(text)
  })
})

describe('summarizeSearch with filters', () => {
  const none = evaluateDateSearch(undefined, undefined)
  const dates = evaluateDateSearch('2027-07-10', '2027-07-14')
  const rv = evaluateFilters({ type: 'rv', hookups: 'yes' })
  const bad = evaluateFilters({ type: 'boat' })

  it('is unchanged when there are no filters', () => {
    expect(summarizeSearch(none, 3)).toBe('3 sites.')
    expect(summarizeSearch(none, 3, evaluateFilters({}))).toBe('3 sites.')
  })

  it('names the filters, with and without dates', () => {
    expect(summarizeSearch(none, 2, rv)).toBe(
      '2 sites. Filters: RV sites, with hookups.',
    )
    expect(summarizeSearch(dates, 1, rv)).toBe(
      '1 site available from 2027-07-10 to 2027-07-14 (4 nights). Filters: RV sites, with hookups.',
    )
  })

  it('says when nothing matches', () => {
    expect(summarizeSearch(none, 0, rv)).toBe(
      'No sites match. Filters: RV sites, with hookups.',
    )
    expect(summarizeSearch(dates, 0, rv)).toBe(
      'No sites available from 2027-07-10 to 2027-07-14 (4 nights). Filters: RV sites, with hookups.',
    )
  })

  it('asks for a fix when dates, filters or both are invalid', () => {
    const badDates = evaluateDateSearch('banana', '')
    expect(summarizeSearch(none, 0, bad)).toBe('Fix the filters to search.')
    expect(summarizeSearch(badDates, 0)).toBe(
      'Fix the dates to search availability.',
    )
    expect(summarizeSearch(badDates, 0, bad)).toBe(
      'Fix the dates and filters to search.',
    )
  })
})

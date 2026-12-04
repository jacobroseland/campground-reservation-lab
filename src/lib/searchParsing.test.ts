import { defaultParseSearch } from '@tanstack/react-router'
import { describe, expect, it } from 'vitest'
import {
  evaluateDateSearch,
  normalizeDateSearch,
  type DateSearchState,
} from './dates'

// The route's real pipeline: the router parses the query string (JSON-parsing
// values that look like JSON, so `null`, `2027` and `true` are not strings),
// then `normalizeDateSearch` (validateSearch), then `evaluateDateSearch`.
// Running the router's own parser here means a change in its behavior breaks
// a test instead of silently changing what the page shows.
function stateFor(queryString: string): DateSearchState {
  const { checkIn, checkOut } = normalizeDateSearch(
    defaultParseSearch(queryString),
  )
  return evaluateDateSearch(checkIn, checkOut)
}

const valid = {
  status: 'valid',
  range: { checkIn: '2027-07-10', checkOut: '2027-07-14' },
}

describe('query string -> search state', () => {
  it.each([
    ['no params', ''],
    ['an empty query', '?'],
    ['empty values (an empty GET form)', '?checkIn=&checkOut='],
    ['both null', '?checkIn=null&checkOut=null'],
    ['unrelated params only', '?utm_source=mail'],
  ])('is "none" for %s', (_label, query) => {
    expect(stateFor(query)).toEqual({ status: 'none' })
  })

  it('reads a valid range, and leaves the date as plain text', () => {
    expect(defaultParseSearch('?checkIn=2027-07-10')).toEqual({
      checkIn: '2027-07-10',
    })
    expect(stateFor('?checkIn=2027-07-10&checkOut=2027-07-14')).toEqual(valid)
    expect(stateFor('?checkOut=2027-07-14&checkIn=2027-07-10')).toEqual(valid)
  })

  // The router JSON-parses `null` into a real null, which counts as missing.
  it.each([
    ['null check-in', '?checkIn=null&checkOut=2027-07-14', 'checkIn'],
    ['null check-out', '?checkIn=2027-07-10&checkOut=null', 'checkOut'],
    ['only check-in', '?checkIn=2027-07-10', 'checkOut'],
    ['empty check-out', '?checkIn=2027-07-10&checkOut=', 'checkOut'],
  ])('treats %s as missing', (_label, query, field) => {
    expect(stateFor(query)).toEqual({
      status: 'invalid',
      problems: [{ field, code: 'missing' }],
    })
  })

  // Parsed as a number, a boolean, an array, or a quoted string; all of these
  // reach us as something other than a date string, and none may crash.
  it.each([
    ['a bare year (parsed as a number)', '?checkIn=2027&checkOut=2027-07-14'],
    ['true (parsed as a boolean)', '?checkIn=true&checkOut=2027-07-14'],
    ['a quoted "null" (a string)', '?checkIn=%22null%22&checkOut=2027-07-14'],
    ['text', '?checkIn=banana&checkOut=2027-07-14'],
    ['an impossible date', '?checkIn=2027-02-31&checkOut=2027-07-14'],
    [
      'a repeated key (an array)',
      '?checkIn=2027-07-10&checkIn=2027-07-11&checkOut=2027-07-14',
    ],
  ])('treats %s as malformed', (_label, query) => {
    expect(stateFor(query)).toEqual({
      status: 'invalid',
      problems: [{ field: 'checkIn', code: 'malformed' }],
    })
  })

  it('reports ordering problems for real dates', () => {
    expect(stateFor('?checkIn=2027-07-10&checkOut=2027-07-10')).toEqual({
      status: 'invalid',
      problems: [{ field: 'checkOut', code: 'same-day' }],
    })
    expect(stateFor('?checkIn=2027-07-14&checkOut=2027-07-10')).toEqual({
      status: 'invalid',
      problems: [{ field: 'checkOut', code: 'before-check-in' }],
    })
  })
})

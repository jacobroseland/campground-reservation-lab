import type { DateRange } from './types'

/**
 * Dates in this app are calendar days written as 'YYYY-MM-DD' strings, never
 * Date objects. Nothing here reads the clock, and the only Date use is UTC
 * arithmetic, so time zones can't change an answer.
 */

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

/** True for 'YYYY-MM-DD' strings that are real calendar days. */
export function isRealIsoDate(value: string): boolean {
  if (!ISO_DATE.test(value)) return false
  const [year, month, day] = value.split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1, day))
  // '2027-02-31' rolls over to March, so a round trip exposes it.
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  )
}

/** The raw search values, as they appear in the URL or a server call. */
export interface DateSearchParams {
  checkIn?: string
  checkOut?: string
}

export type DateProblem =
  | { field: 'checkIn' | 'checkOut'; code: 'missing' | 'malformed' }
  | { field: 'checkOut'; code: 'same-day' | 'before-check-in' }

export type DateSearchState =
  | { status: 'none' }
  | { status: 'valid'; range: DateRange }
  | { status: 'invalid'; problems: DateProblem[] }

function present(value: string | undefined): value is string {
  return value !== undefined && value.trim() !== ''
}

/**
 * Decides what a date search means. Returns data and never throws, so the
 * route can show messages for any URL. Blank values count as missing.
 */
export function evaluateDateSearch(
  checkIn?: string,
  checkOut?: string,
): DateSearchState {
  const hasCheckIn = present(checkIn)
  const hasCheckOut = present(checkOut)
  if (!hasCheckIn && !hasCheckOut) return { status: 'none' }

  const problems: DateProblem[] = []
  const inValue = hasCheckIn ? checkIn.trim() : ''
  const outValue = hasCheckOut ? checkOut.trim() : ''

  if (!hasCheckIn) problems.push({ field: 'checkIn', code: 'missing' })
  else if (!isRealIsoDate(inValue)) {
    problems.push({ field: 'checkIn', code: 'malformed' })
  }

  if (!hasCheckOut) problems.push({ field: 'checkOut', code: 'missing' })
  else if (!isRealIsoDate(outValue)) {
    problems.push({ field: 'checkOut', code: 'malformed' })
  }

  if (problems.length > 0) return { status: 'invalid', problems }

  // Both are real dates, and ISO strings sort in calendar order.
  if (outValue === inValue) {
    return {
      status: 'invalid',
      problems: [{ field: 'checkOut', code: 'same-day' }],
    }
  }
  if (outValue < inValue) {
    return {
      status: 'invalid',
      problems: [{ field: 'checkOut', code: 'before-check-in' }],
    }
  }
  return { status: 'valid', range: { checkIn: inValue, checkOut: outValue } }
}

export function normalizeParam(value: unknown): string | undefined {
  if (value === undefined || value === null) return undefined
  // The router's parser can turn '?checkIn=2027' into a number, or a value
  // into an array or object. Making it a string lets the date check report it
  // as malformed instead of crashing.
  const text =
    typeof value === 'string'
      ? value
      : typeof value === 'object'
        ? JSON.stringify(value)
        : String(value)
  const trimmed = text.trim()
  return trimmed === '' ? undefined : trimmed
}

/**
 * The route's `validateSearch`. It only normalizes types and never throws, so
 * a hand-edited URL can't send the visitor to an error page. Whether the
 * values mean anything is decided by `evaluateDateSearch`.
 */
export function normalizeDateSearch(
  raw: Record<string, unknown>,
): DateSearchParams {
  return {
    checkIn: normalizeParam(raw.checkIn),
    checkOut: normalizeParam(raw.checkOut),
  }
}

const MS_PER_DAY = 24 * 60 * 60 * 1000

function toUtcDay(isoDate: string): number {
  const [year, month, day] = isoDate.split('-').map(Number)
  return Date.UTC(year, month - 1, day)
}

/** The ISO date `days` after (or, if negative, before) a valid ISO date. UTC arithmetic only. */
export function addDays(isoDate: string, days: number): string {
  return new Date(toUtcDay(isoDate) + days * MS_PER_DAY)
    .toISOString()
    .slice(0, 10)
}

/** Whole nights in a range of valid ISO dates. */
export function countNights(range: DateRange): number {
  return Math.round(
    (toUtcDay(range.checkOut) - toUtcDay(range.checkIn)) / MS_PER_DAY,
  )
}

/**
 * Ranges are half-open: check-in is included, check-out is not, so a stay
 * ending on the 14th does not collide with one starting on the 14th.
 */
export function rangesOverlap(a: DateRange, b: DateRange): boolean {
  return a.checkIn < b.checkOut && b.checkIn < a.checkOut
}

import { describe, expect, it } from 'vitest'
import {
  siteFacts,
  describeUnmet,
  isMapMatch,
  markerLabel,
  statusLines,
  summarizeMap,
} from './mapStatus'
import type { SiteMapStatus } from './siteSearch'

const ok: SiteMapStatus = { unmet: [], bookedForDates: false }
const range = { checkIn: '2027-07-10', checkOut: '2027-07-14' }
const tonight = (state: 'available' | 'booked') => ({
  date: '2026-12-05',
  statuses: { s: state },
})

describe('statusLines', () => {
  it('uses different wording for a filter mismatch and for booked dates', () => {
    const mismatch = statusLines(
      's',
      { unmet: ['type'], bookedForDates: false },
      { range, filters: { type: 'rv' } },
    )
    const booked = statusLines(
      's',
      { unmet: [], bookedForDates: true },
      { range },
    )
    expect(mismatch[0]).toEqual({
      kind: 'filters',
      text: 'Doesn’t match your filters: RV sites only.',
    })
    expect(booked[0].kind).toBe('booked')
    expect(booked[0].text).toMatch(/^Booked for your dates \(/)
    expect(mismatch[0].text).not.toMatch(/booked/i)
    expect(booked[0].text).not.toMatch(/filters/i)
  })

  it('gives both reasons when both apply', () => {
    const lines = statusLines(
      's',
      { unmet: ['guests', 'hookups'], bookedForDates: true },
      { range, filters: { minGuests: 6, hookups: true } },
    )
    expect(lines.map((l) => l.kind)).toEqual(['filters', 'booked'])
    expect(lines[0].text).toContain('sleeps at least 6, hookups only')
  })

  it('says available for the dates only when nothing is wrong', () => {
    expect(statusLines('s', ok, { range }).map((l) => l.kind)).toEqual([
      'available',
    ])
    // Fails a filter but is free: no "available" claim next to the mismatch.
    expect(
      statusLines(
        's',
        { unmet: ['type'], bookedForDates: false },
        { range, filters: { type: 'tent' } },
      ).map((l) => l.kind),
    ).toEqual(['filters'])
  })

  it('with no dates, gives tonight, plus the filter line when it applies', () => {
    expect(statusLines('s', ok, { tonight: tonight('booked') })).toEqual([
      { kind: 'tonight-booked', text: 'Booked tonight.' },
    ])
    expect(
      statusLines(
        's',
        { unmet: ['hookups'], bookedForDates: false },
        { tonight: tonight('available'), filters: { hookups: true } },
      ).map((l) => l.kind),
    ).toEqual(['filters', 'tonight-available'])
  })

  it('never returns an empty list for a normal search', () => {
    expect(statusLines('s', ok, { tonight: tonight('available') })).not.toEqual(
      [],
    )
  })
})

describe('describeUnmet', () => {
  it('names tent filters too', () => {
    expect(describeUnmet(['type'], { type: 'tent' })).toBe('tent sites only')
  })
})

describe('markerLabel', () => {
  it('starts with the site and type, then the status words', () => {
    expect(
      markerLabel('Cedar Nook', 'tent', [
        { kind: 'tonight-booked', text: 'Booked tonight.' },
      ]),
    ).toBe('Cedar Nook. Tent site. Booked tonight.')
  })
})

describe('isMapMatch and summarizeMap', () => {
  const statuses: SiteMapStatus[] = [
    ok,
    { unmet: ['type'], bookedForDates: false },
    { unmet: [], bookedForDates: true },
  ]
  it('counts only sites that pass both', () => {
    expect(statuses.filter(isMapMatch)).toHaveLength(1)
  })
  it('summarizes with the right reason for each kind of search', () => {
    expect(summarizeMap(statuses, { hasDates: false, hasFilters: false })).toBe(
      'Showing all 3 campsites.',
    )
    expect(summarizeMap(statuses, { hasDates: true, hasFilters: true })).toBe(
      '1 of 3 campsites are available for your dates and match your filters. The others are dimmed on the map, with the reason.',
    )
    expect(
      summarizeMap(statuses, { hasDates: false, hasFilters: true }),
    ).toMatch(/^1 of 3 campsites match your filters\./)
    expect(summarizeMap([ok, ok], { hasDates: true, hasFilters: false })).toBe(
      '2 of 2 campsites are available for your dates.',
    )
  })
})

describe('siteFacts', () => {
  const base = {
    id: 'a',
    name: 'A',
    slug: 'a',
    description: 'x',
    nightlyPriceCents: 1000,
  }
  it('gives type and capacity, and hookups only when the site has them', () => {
    expect(
      siteFacts({ ...base, type: 'tent', maxOccupancy: 4, hasHookups: false }),
    ).toEqual(['Tent site', 'Sleeps 4'])
    expect(
      siteFacts({ ...base, type: 'rv', maxOccupancy: 6, hasHookups: true }),
    ).toEqual(['RV site', 'Sleeps 6', 'Hookups'])
  })
})
